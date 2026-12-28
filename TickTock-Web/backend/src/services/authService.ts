import type { Admin, User } from '@prisma/client';
import { prisma } from '../prisma';
import { hashPassword, comparePassword } from '../utils/password';
import { signAccessToken } from '../utils/jwt';
import { AppError } from '../utils/AppError';
import { logOperation } from '../utils/operationLog';
import { sendMail } from './mailService';
import { authenticateFrontendUser, findActiveFrontendUser, isAdminProfile, requireUserManagedPassword } from './frontendAccount';
import { isUacAccount, renameUacUsername, usernameRule, validUsername } from './uacUsername';
import {
  createRefreshSession,
  revokeCurrentRefreshSession,
  revokeRefreshSessionsForSubject,
  rotateRefreshSession,
} from './refreshSessionService';

export class AuthService {
  private static getRegisterCodeTtlMinutes() {
    const val = Number(process.env.REGISTER_CODE_TTL_MINUTES || 10);
    return Number.isFinite(val) && val > 0 ? val : 10;
  }

  private static generateCode() {
    return Math.floor(100000 + Math.random() * 900000).toString();
  }

  /**
   * 注册前发送邮箱验证码
   */
  static async sendRegisterCode(email: string) {
    const existingAdmin = await prisma.admin.findUnique({ where: { email } });
    if (existingAdmin) {
      throw new AppError(400, '该邮箱已被使用', 'EMAIL_EXISTS');
    }

    const existingUser = await prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      throw new AppError(400, '该邮箱已注册', 'EMAIL_EXISTS');
    }

    const code = this.generateCode();
    const ttlMinutes = this.getRegisterCodeTtlMinutes();
    const expiresAt = new Date(Date.now() + ttlMinutes * 60 * 1000);

    await prisma.emailVerificationCode.deleteMany({
      where: { email, purpose: 'REGISTER' },
    });

    await prisma.emailVerificationCode.create({
      data: { email, purpose: 'REGISTER', code, expiresAt },
    });

    await sendMail({
      to: email,
      subject: 'TickTock 注册验证码',
      text: `您的注册验证码是 ${code}，${ttlMinutes} 分钟内有效。`,
      html: `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#111827;">
        <h2 style="margin:0 0 12px;">TickTock 注册验证</h2>
        <p>您的验证码为：</p>
        <p style="font-size:28px;font-weight:700;letter-spacing:4px;margin:8px 0 12px;">${code}</p>
        <p>该验证码 <strong>${ttlMinutes} 分钟内有效</strong>，请勿泄露给他人。</p>
      </div>`,
    });

    return { message: '验证码已发送，请查收邮箱' };
  }

  /**
   * 用户登录 (支持邮箱或用户名登录)
   */
  static async userLogin(account: string, passwordString: string, ip: string) {
    const user = await authenticateFrontendUser(account, passwordString);
    return this.startUserSession(user, ip);
  }

  static async startUserSession(user: User, ip: string) {
    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date(), lastLoginIp: ip },
    });

    const payload = { userId: user.id, email: user.email };
    const accessToken = signAccessToken(payload);
    const refreshSession = await createRefreshSession('USER', user.id);

    return {
      accessToken,
      refreshToken: refreshSession.token,
      refreshExpiresAt: refreshSession.expiresAt,
      user: { id: user.id, email: user.email, name: user.name, ...(user.avatar ? {avatar:user.avatar} : {}) },
    };
  }

  /**
   * 用户注册
   */
  static async userRegister(email: string, name: string, passwordString: string, verificationCode: string, ip: string) {
    // 管理员邮箱不允许注册为普通用户
    const existingAdmin = await prisma.admin.findUnique({ where: { email } });
    if (existingAdmin) {
      throw new AppError(400, '该邮箱已被使用', 'EMAIL_EXISTS');
    }

    const existingUser = await prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      throw new AppError(400, '该邮箱已注册', 'EMAIL_EXISTS');
    }

    const verifyRecord = await prisma.emailVerificationCode.findFirst({
      where: {
        email,
        purpose: 'REGISTER',
        code: verificationCode,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    });
    if (!verifyRecord) {
      throw new AppError(400, '验证码错误或已过期', 'INVALID_VERIFICATION_CODE');
    }

    const hashedPassword = await hashPassword(passwordString);
    const user = await prisma.$transaction(async (tx) => {
      const consumed = await tx.emailVerificationCode.deleteMany({
        where: { id: verifyRecord.id, expiresAt: { gt: new Date() } },
      });
      if (!consumed.count) throw new AppError(400, '验证码已失效', 'INVALID_VERIFICATION_CODE');
      return tx.user.create({ data: { email, name, password: hashedPassword, status: 'ACTIVE' } });
    });
    return this.startUserSession(user, ip);

  }

  /**
   * 修改密码
   */
  static async resetPassword(userId: string, oldPasswordString: string, newPasswordString: string) {
    requireUserManagedPassword(userId);
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new AppError(404, '用户不存在', 'USER_NOT_FOUND');
    }

    const isMatch = await comparePassword(oldPasswordString, user.password);
    if (!isMatch) {
      throw new AppError(400, '旧密码错误', 'WRONG_PASSWORD');
    }

    const hashedPassword = await hashPassword(newPasswordString);
    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: { password: hashedPassword },
      });
      await revokeRefreshSessionsForSubject(tx, 'USER', userId);
    });

    return { message: '密码修改成功' };
  }

  /**
   * 获取当前用户信息
   */
  static async getMe(userTokenInfo: any) {
    const user = await prisma.user.findUnique({
      where: { id: userTokenInfo.id },
      select: { id: true, email: true, name: true, avatar:true, status: true, createdAt: true },
    });
    if (!user) throw new AppError(404, '用户不存在', 'USER_NOT_FOUND');
    return { user };
  }

  /**
   * 更新用户个人资料
   */
  static async updateProfile(userId: string, data: { name?: string; avatar?: string }) {
    return prisma.$transaction(async tx => {
      const [current] = await tx.$queryRaw<Pick<User, 'id' | 'email' | 'name' | 'status'>[]>`
        SELECT id, email, name, status FROM users WHERE id = ${userId} FOR UPDATE`;
      if (!current || current.status !== 'ACTIVE') throw new AppError(404, '用户不存在', 'USER_NOT_FOUND');
      if (data.avatar && !await tx.localImage.findUnique({ where: { userId_id: { userId, id: data.avatar.slice(9) } }, select: { id: true } })) {
        throw new AppError(400, '头像尚未上传', 'IMAGE_MISSING');
      }

      let name = data.name;
      if (name !== undefined && name !== current.name) {
        if (!validUsername(name)) throw new AppError(400, usernameRule, 'INVALID_USERNAME');
        if (isUacAccount(userId)) name = await renameUacUsername(current, name);
      }
      const user = await tx.user.update({
        where: { id: userId }, data: { name, avatar: data.avatar },
        select: { id: true, email: true, name: true, avatar: true, status: true, createdAt: true },
      });
      return { user };
    }, { timeout: 20_000 });
  }

  /**
   * 忘记密码 — 生成验证码（邮件发送预留）
   */
  static async forgotPassword(email: string) {
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user || isAdminProfile(user.id)) {
      // 不暴露用户是否存在，统一返回成功提示
      return { message: '如果该邮箱已注册，验证码将发送到您的邮箱' };
    }

    if (user.status !== 'ACTIVE') {
      return { message: '如果该邮箱已注册，验证码将发送到您的邮箱' };
    }

    const code = this.generateCode();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 分钟有效

    await prisma.user.update({
      where: { id: user.id },
      data: { resetCode: code, resetCodeExpiresAt: expiresAt },
    });

    await sendMail({
      to: email,
      subject: 'TickTock 密码重置验证码',
      text: `您的验证码是 ${code}，10 分钟内有效。`,
      html: `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#111827;">
        <h2 style="margin:0 0 12px;">TickTock 密码重置</h2>
        <p>您的验证码为：</p>
        <p style="font-size:28px;font-weight:700;letter-spacing:4px;margin:8px 0 12px;">${code}</p>
        <p>该验证码 <strong>10 分钟内有效</strong>，请勿泄露给他人。</p>
      </div>`,
    });

    return { message: '如果该邮箱已注册，验证码将发送到您的邮箱' };
  }

  /**
   * 验证重置码并重置密码
   */
  static async verifyResetCode(email: string, code: string, newPassword: string) {
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user || isAdminProfile(user.id) || !user.resetCode || !user.resetCodeExpiresAt) {
      throw new AppError(400, '验证码无效或已过期', 'INVALID_RESET_CODE');
    }

    if (user.resetCode !== code) {
      throw new AppError(400, '验证码错误', 'INVALID_RESET_CODE');
    }

    if (new Date() > user.resetCodeExpiresAt) {
      await prisma.user.update({
        where: { id: user.id },
        data: { resetCode: null, resetCodeExpiresAt: null },
      });
      throw new AppError(400, '验证码已过期，请重新获取', 'RESET_CODE_EXPIRED');
    }

    const hashedPassword = await hashPassword(newPassword);
    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { password: hashedPassword, resetCode: null, resetCodeExpiresAt: null },
      });
      await revokeRefreshSessionsForSubject(tx, 'USER', user.id);
    });

    return { message: '密码重置成功，请使用新密码登录' };
  }

  /**
   * 管理员登录
   */
  static async adminLogin(email: string, passwordString: string, ip: string) {
    const admin = await prisma.admin.findUnique({ where: { email } });

    if (!admin || admin.status !== 'ACTIVE') {
      throw new AppError(401, 'Invalid credentials or disabled account', 'UNAUTHORIZED');
    }

    const isValid = await comparePassword(passwordString, admin.password);
    if (!isValid) {
      throw new AppError(401, 'Invalid credentials', 'UNAUTHORIZED');
    }

    return this.startAdminSession(admin, ip);
  }

  static async startAdminSession(admin: Admin, ip: string) {
    await prisma.admin.update({
      where: { id: admin.id },
      data: { lastLoginAt: new Date() },
    });

    await logOperation(admin.id, admin.email, 'admin_login', null, 'system', ip);

    const payload = { adminId: admin.id, role: admin.role };
    const accessToken = signAccessToken(payload);
    const refreshSession = await createRefreshSession('ADMIN', admin.id);

    return {
      accessToken,
      refreshToken: refreshSession.token,
      refreshExpiresAt: refreshSession.expiresAt,
      admin: { id: admin.id, email: admin.email, name: admin.name, role: admin.role },
    };
  }

  /**
   * 管理员登出
   */
  static async adminLogout(token: string | undefined, ip: string) {
    const adminId = await revokeCurrentRefreshSession('ADMIN', token);
    if (adminId) {
      const admin = await prisma.admin.findUnique({ where: { id: adminId }, select: { email: true } });
      if (admin) {
        await logOperation(adminId, admin.email, 'admin_logout', null, 'system', ip);
      }
    }
    return { message: 'Logged out successfully' };
  }

  /**
   * 用户登出
   */
  static async userLogout(token?: string) {
    await revokeCurrentRefreshSession('USER', token);
    return { message: 'Logged out successfully' };
  }

  /**
   * 用户刷新 token
   */
  static async userRefreshToken(token: string) {
    const rotated = await rotateRefreshSession('USER', token, async (id) => {
      const user = await findActiveFrontendUser(id);
      if (!user) {
        await revokeRefreshSessionsForSubject(prisma, 'USER', id);
        throw new AppError(401, 'User disabled or not found', 'UNAUTHORIZED');
      }
      return {
        user: { id: user.id, email: user.email, name: user.name, ...(user.avatar ? { avatar: user.avatar } : {}) },
        accessToken: signAccessToken({ userId: user.id, email: user.email }),
      };
    });
    return {
      ...rotated.prepared!,
      refreshToken: rotated.token,
      refreshExpiresAt: rotated.expiresAt,
    };
  }

  /**
   * 管理员刷新 token
   */
  static async adminRefreshToken(token: string) {
    const rotated = await rotateRefreshSession('ADMIN', token);
    const admin = await prisma.admin.findUnique({ where: { id: rotated.subjectId } });
    if (!admin || admin.status !== 'ACTIVE') {
      await revokeRefreshSessionsForSubject(prisma, 'ADMIN', rotated.subjectId);
      throw new AppError(401, 'Admin disabled or not found', 'UNAUTHORIZED');
    }

    const payload = { adminId: admin.id, role: admin.role };
    return {
      admin: { id: admin.id, email: admin.email, name: admin.name, role: admin.role },
      accessToken: signAccessToken(payload),
      refreshToken: rotated.token,
      refreshExpiresAt: rotated.expiresAt,
    };
  }
}
