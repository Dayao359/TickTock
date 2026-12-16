/* Run after build with node --test tests/uac-flow.cjs. All identities are fixtures. */
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const http = require('node:http');
const jwt = require('jsonwebtoken');
const storage = require('../dist/prisma');
const { startLogin, readTransaction, finishLogin, openLocalSession } = require('../dist/services/uac');

test('desktop, web, admin and mobile sessions, desktop MFA and email account flows', async (t) => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'fixture', alg: 'RS256', use: 'sig' };
  const codes = new Map();
  const challenges = new Map();
  const mailRequests = new Map();
  const secret = crypto.randomBytes(32).toString('hex');
  const subject = 'fixture-subject';
  const admin = { id: 'fixture-admin', name: 'Admin', email: 'admin@example.test', role: 'SUPER_ADMIN', status: 'ACTIVE' };
  const workspace = { id: 'admin:' + admin.id, name: admin.name, email: admin.email, status: 'ACTIVE' };
  const server = http.createServer(async (req, res) => {
    const path = req.url.split('?')[0];
    res.setHeader('content-type', 'application/json');
    if (path.endsWith('/.well-known/openid-configuration')) {
      res.end(JSON.stringify({ issuer, authorization_endpoint: issuer + '/authorize', token_endpoint: issuer + '/token',
        jwks_uri: issuer + '/keys', response_types_supported: ['code'], subject_types_supported: ['public'],
        id_token_signing_alg_values_supported: ['RS256'], authorization_response_iss_parameter_supported: true }));
    } else if (path.endsWith('/native-auth/challenge')) {
      let raw = '';
      for await (const chunk of req) raw += chunk;
      const form = new URLSearchParams(raw);
      if (form.get('client_id') !== 'ticktock-desktop') { res.writeHead(400); res.end('{}'); return; }
      const session = form.get('auth_session') || crypto.randomUUID();
      const saved = challenges.get(session) || { params: form, expected: null };
      const stage = form.get('challenge_type');
      if (saved.expected !== stage) { res.writeHead(400); res.end('{}'); return; }
      if (stage === 'totp') {
        if (form.get('totp') !== '123456') { res.writeHead(400); res.end('{}'); return; }
        const code = crypto.randomUUID();
        saved.params.set('redirect_uri', 'https://ticktock.example.com/api/v1/auth/uac/callback');
        codes.set(code, saved.params);
        challenges.delete(session);
        res.end(JSON.stringify({ authorization_code: code }));
        return;
      }
      saved.expected = stage === null ? 'username' : stage === 'username' ? 'password' : 'totp';
      challenges.set(session, saved);
      res.writeHead(401);
      res.end(JSON.stringify({ error: 'insufficient_authorization', auth_session: session, challenges: [{ type: saved.expected, id: saved.expected }] }));
    } else if (path.includes('/ticktock-registration/')) {
      let raw = '';
      for await (const chunk of req) raw += chunk;
      const form = new URLSearchParams(raw);
      const operation = path.includes('/recovery/') ? 'recover' : 'register';
      if (path.endsWith('/code') && form.get('email') === 'fixture@example.test') {
        const request = crypto.randomUUID();
        mailRequests.set(request, operation);
        res.end(JSON.stringify({ request }));
      } else if (path.endsWith('/complete') && mailRequests.get(form.get('request')) === operation &&
          form.get('code') === '12345678' && form.get('password') === 'fixture-password' &&
          (operation === 'recover' || form.get('username') === 'tester')) {
        mailRequests.delete(form.get('request'));
        res.end(JSON.stringify({ status: 'complete' }));
      } else { res.writeHead(400); res.end(JSON.stringify({ error: 'invalid_code' })); }
    } else if (path.endsWith('/keys')) {
      res.end(JSON.stringify({ keys: [jwk] }));
    } else if (path.endsWith('/token')) {
      let raw = '';
      for await (const chunk of req) raw += chunk;
      const form = new URLSearchParams(raw);
      const entry = codes.get(form.get('code'));
      codes.delete(form.get('code'));
      const challenge = crypto.createHash('sha256').update(form.get('code_verifier') || '').digest('base64url');
      const match = entry && entry.get('code_challenge') === challenge && entry.get('redirect_uri') === form.get('redirect_uri');
      const client = entry?.get('client_id');
      const credentialOK = ['ticktock-mobile', 'ticktock-desktop'].includes(client) ? form.get('client_id') === client :
        req.headers.authorization?.startsWith('Basic ') &&
        decodeURIComponent(Buffer.from(req.headers.authorization.slice(6), 'base64').toString()) === client + ':' + secret;
      if (!match || !credentialOK) { res.writeHead(400); res.end(JSON.stringify({ error: 'invalid_grant' })); return; }
      const id = jwt.sign({ sub: subject, email: admin.email, email_verified: true, azp: client, nonce: entry.get('nonce') },
        privateKey, { algorithm: 'RS256', keyid: 'fixture', issuer, audience: client, expiresIn: '5m' });
      res.end(JSON.stringify({ token_type: 'Bearer', access_token: 'fixture', id_token: id }));
    } else { res.writeHead(404); res.end(); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const issuer = 'http://127.0.0.1:' + server.address().port + '/realms/test';
  t.after(() => { server.closeAllConnections(); server.close(); });
  const digest = crypto.createHash('sha256').update(JSON.stringify([issuer, subject])).digest('hex');
  Object.assign(process.env, { NODE_ENV: 'test', UAC_ISSUER: issuer, UAC_WEB_SECRET: secret,
    UAC_WEB_ORIGIN: 'https://ticktock.example.com',
    JWT_SECRET: crypto.randomBytes(48).toString('hex'), UAC_ACCOUNT_BINDINGS: JSON.stringify({ [digest]: workspace.id }) });
  const original = storage.prisma;
  storage.prisma = {
    user: { findUnique: async ({where}) => where.id === workspace.id ? workspace : null, update: async () => workspace },
    admin: { findUnique: async ({where}) => where.id === admin.id ? admin : null, update: async () => admin },
    refreshSession: { create: async () => ({}) }, operationLog: { create: async () => ({}) },
  };
  t.after(() => { storage.prisma = original; });

  for (const target of ['user', 'admin', 'mobile', 'desktop']) {
    const begin = await startLogin(target);
    const query = new URL(begin.authorizationUrl).searchParams;
    assert.equal(query.get('code_challenge_method'), 'S256');
    const code = crypto.randomUUID();
    codes.set(code, query);
    const params = new URLSearchParams({ code, state: begin.state, iss: issuer });
    const result = await finishLogin(readTransaction(begin.proof), params, '127.0.0.1');
    assert.equal((result.user || result.admin).id, target === 'admin' ? admin.id : workspace.id);
    const session = jwt.verify(result.accessToken, process.env.JWT_SECRET);
    assert.equal(session.userId || session.adminId, target === 'admin' ? admin.id : workspace.id);
  }
  const express = require('express');
  const app = express();
  app.use(express.json());
  app.use('/api/v1/auth/uac', require('../dist/routes/uac').default);
  const browser = require('supertest').agent(app);
  const post = (path, body) => browser.post('/api/v1/auth/uac/desktop/' + path).set('X-Requested-With', 'XMLHttpRequest').send(body);
  const step = await post('login', { account: 'tester', password: 'fixture-password' }).expect(200);
  assert.equal(step.body.data.type, 'totp');
  const authenticated = await post('verify', { ...step.body.data, code: '123456' }).expect(200);
  assert.equal(authenticated.body.data.user.id, workspace.id);
  assert.ok(authenticated.headers['set-cookie'].some(c => c.startsWith('ticktock_user_refresh=') && c.includes('HttpOnly')));
  for (const operation of ['register', 'recover']) {
    const code = await post(operation + '/code', { email: 'fixture@example.test' }).expect(200);
    const completed = await post(operation + '/complete', { request: code.body.data.request, code: '12345678',
      username: 'tester', password: 'fixture-password' }).expect(200);
    assert.equal(completed.body.data.complete, true);
  }
  await assert.rejects(openLocalSession(issuer, 'another-subject', admin.email, 'admin', '127.0.0.1'), {code:'UAC_ADMIN'});
  workspace.status = 'PENDING';
  await assert.rejects(openLocalSession(issuer, subject, admin.email, 'user', '127.0.0.1'), {code:'UAC_PENDING'});
});
