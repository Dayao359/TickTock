import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import jwt from 'jsonwebtoken';
import type { Configuration } from 'openid-client';
import { AppError } from '../utils/AppError';
import { prisma } from '../prisma';
import { findActiveFrontendUser, isAdminProfile } from './frontendAccount';
import { AuthService } from './authService';
import { uacIdentity, validUsername } from './uacUsername';

export type LoginTarget = 'user' | 'admin' | 'mobile' | 'desktop';
type Transaction = { target: LoginTarget; state: string; nonce: string; verifier: string };
export function webOrigin() {
  const origin = process.env.UAC_WEB_ORIGIN?.trim();
  if (!origin) throw new AppError(503, '未配置统一登录回调站点', 'UAC_DISABLED');
  return new URL(origin).origin;
}
export const usingUac = () => Boolean(process.env.UAC_ISSUER);
export const desktopClientId = () => process.env.UAC_DESKTOP_CLIENT_ID || 'ticktock-desktop';
export const mobileReturn = 'ticktock://auth/callback';
const returnUri = (target: LoginTarget) => target === 'mobile' ? mobileReturn : webOrigin() + '/api/v1/auth/uac/callback';
const configs = new Map<string, Promise<Configuration>>();

async function discover(target: LoginTarget) {
  if (!process.env.UAC_ISSUER) throw new AppError(503, '统一登录尚未配置', 'UAC_DISABLED');
  const oidc = await import('openid-client');
  const issuer = new URL(process.env.UAC_ISSUER);
  const publicClient = target === 'desktop' || target === 'mobile';
  const clientId = target === 'desktop' ? desktopClientId() : target === 'mobile' ? 'ticktock-mobile' : 'ticktock-web';
  const key = issuer.href + '|' + clientId;
  let config = configs.get(key);
  if (!config) {
    let secret: string | undefined;
    if (!publicClient) {
      secret = process.env.UAC_WEB_SECRET_FILE
        ? readFileSync(process.env.UAC_WEB_SECRET_FILE, 'utf8').trim() : process.env.UAC_WEB_SECRET;
      if (!secret) throw new AppError(503, '网页登录尚未配置', 'UAC_DISABLED');
    }
    const execute = [oidc.enableNonRepudiationChecks];
    if (process.env.NODE_ENV === 'test' && issuer.hostname === '127.0.0.1') execute.push(oidc.allowInsecureRequests);
    config = oidc.discovery(issuer, clientId, { id_token_signed_response_alg: 'RS256' },
      publicClient ? oidc.None() : oidc.ClientSecretBasic(secret), { execute, timeout: 10 });
    configs.set(key, config);
    config.catch(() => configs.delete(key));
  }
  return config;
}

function transactionKey() {
  return createHmac('sha256', process.env.JWT_SECRET!).update('ticktock/oidc/transaction/v1').digest();
}

export function readTransaction(proof: string): Transaction {
  try {
    const payload = jwt.verify(proof, transactionKey(), { algorithms: ['HS256'], audience: 'ticktock-oidc-flow' });
    if (typeof payload === 'object' && ['user','admin','mobile','desktop'].includes(payload.target) &&
        [payload.nonce,payload.state,payload.verifier].every(v => typeof v === 'string' && v.length > 20)) {
      return payload as Transaction;
    }
  } catch { /* Missing, expired and invalid proofs have the same recovery path. */ }
  throw new AppError(400, '登录请求已失效，请重新登录', 'UAC_FLOW');
}

export async function startLogin(target: LoginTarget, reauthenticate = false) {
  const oidc = await import('openid-client');
  const config = await discover(target);
  const tx: Transaction = { target, verifier: oidc.randomPKCECodeVerifier(), nonce: oidc.randomNonce(), state: oidc.randomState() };
  const authorizationUrl = oidc.buildAuthorizationUrl(config, {
    ...(reauthenticate ? { prompt: 'login' } : {}),
    redirect_uri: returnUri(target), scope: 'openid email', nonce: tx.nonce, state: tx.state,
    code_challenge_method: 'S256', code_challenge: await oidc.calculatePKCECodeChallenge(tx.verifier),
  }).href;
  const proof = jwt.sign(tx, transactionKey(), { algorithm: 'HS256', audience: 'ticktock-oidc-flow', expiresIn: '10m' });
  return { authorizationUrl, proof, state: tx.state };
}

// Existing accounts are bound by operator-confirmed immutable IDs. Never infer
// ownership or administrative privileges from an email address or a realm role.
export async function openLocalSession(issuer: string, sub: string, email: string, target: LoginTarget, ip: string, username?: string) {
  const { id, automatic } = uacIdentity(issuer, sub);
  if (target === 'admin') {
    if (!isAdminProfile(id)) throw new AppError(403, '此账号没有管理后台权限', 'UAC_ADMIN');
    const admin = await prisma.admin.findUnique({ where: { id: id.slice('admin:'.length) } });
    if (!admin || admin.status !== 'ACTIVE') throw new AppError(403, '此账号没有管理后台权限', 'UAC_ADMIN');
    return AuthService.startAdminSession(admin, ip);
  }
  let user = await prisma.user.findUnique({ where: { id } });
  if (!user && automatic) {
    try {
      await prisma.$transaction(async tx => {
        if (await tx.admin.findUnique({ where: { email }, select: { id: true } })) {
          throw new AppError(409, '已有账号需要管理员核对绑定', 'UAC_BIND');
        }
        const name = username && validUsername(username) ? username : email.split('@')[0].slice(0, 50);
        await tx.user.create({ data: { id, email, name, password: '', status: 'ACTIVE' } });
      });
    } catch (error) {
      if (!(typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002')) throw error;
    }
    user = await prisma.user.findUnique({ where: { id } });
  }
  if (!user) throw new AppError(409, '已有账号需要管理员核对绑定', 'UAC_BIND');
  if (user.status === 'PENDING' && automatic) {
    await prisma.user.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'ACTIVE' } });
    user = await prisma.user.findUniqueOrThrow({ where: { id } });
  }
  if (user.status === 'PENDING') throw new AppError(403, '账号正在等待管理员审核', 'UAC_PENDING');
  if (!(await findActiveFrontendUser(id))) throw new AppError(403, '此账号当前不可用', 'UAC_INACTIVE');
  return AuthService.startUserSession(user, ip);
}

export async function finishLogin(tx: Transaction, params: URLSearchParams, ip: string) {
  const oidc = await import('openid-client');
  const config = await discover(tx.target);
  const callback = new URL(returnUri(tx.target));
  callback.search = params.toString();
  let claims;
  try {
    const result = await oidc.authorizationCodeGrant(config, callback, {
      pkceCodeVerifier: tx.verifier, expectedNonce: tx.nonce, expectedState: tx.state, idTokenExpected: true,
    });
    claims = result.claims();
  } catch {
    throw new AppError(400, 'UAC 登录未完成，请重试', 'UAC_FLOW');
  }
  if (!claims || typeof claims.sub !== 'string' || !claims.sub || claims.email_verified !== true ||
      typeof claims.email !== 'string' || !claims.email.includes('@') || claims.email.length > 191 ||
      (claims.azp !== undefined && claims.azp !== config.clientMetadata().client_id)) {
    throw new AppError(403, '请先在 UAC 验证邮箱，再登录', 'UAC_EMAIL');
  }
  return openLocalSession(claims.iss, claims.sub, claims.email, tx.target, ip,
    typeof claims.preferred_username === 'string' ? claims.preferred_username : undefined);
}
