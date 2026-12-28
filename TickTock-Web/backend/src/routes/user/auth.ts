import { Router } from 'express';
import { z } from 'zod';
import { validateBody } from '../../middleware/validateBody';
import { userAuth } from '../../middleware/userAuth';
import { authLimiter } from '../../middleware/rateLimiter';
import { success } from '../../utils/response';
import { asyncHandler } from '../../utils/asyncHandler';
import { AuthService } from '../../services/authService';
import { usernameRule, validUsername } from '../../services/uacUsername';
import { requireAjax } from '../../middleware/requireAjax';
import { AppError } from '../../utils/AppError';
import { setLoginPrompt, clearRefreshCookie } from '../../utils/refreshCookie';
import { nativeSession, sendUserSession, userRefreshToken } from '../../utils/userSession';

const router = Router();

const loginSchema = z.object({
  account: z.string().min(1),
  password: z.string().min(1),
});

const registerSchema = z.object({
  email: z.string().email(),
  name: z.string().refine(validUsername, usernameRule),
  password: z.string().min(6),
  verificationCode: z.string().length(6, '验证码为6位数字'),
});

const resetPasswordSchema = z.object({
  oldPassword: z.string().min(6),
  newPassword: z.string().min(6),
});

const forgotPasswordSchema = z.object({
  email: z.string().email('请输入有效的邮箱地址'),
});

const sendRegisterCodeSchema = z.object({
  email: z.string().email('请输入有效的邮箱地址'),
});

const verifyResetCodeSchema = z.object({
  email: z.string().email(),
  code: z.string().length(6, '验证码为6位数字'),
  newPassword: z.string().min(6, '密码长度至少6位'),
});

const updateProfileSchema = z.object({
  avatar: z.string().regex(/^tt-image:[a-f0-9]{64}$/).optional(),
  name: z.string().min(1).max(50).optional(),
});

router.post(
  /**
   * @openapi
   * /auth/login:
   *   post:
   *     summary: 用户登录
   *     tags: [Auth]
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [account, password]
   *             properties:
   *               account: { type: string, description: 邮箱或用户名 }
   *               password: { type: string }
   *     responses:
   *       200:
   *         description: 成功，返回访问令牌并设置 HttpOnly 刷新 Cookie
   */
  '/login',
  authLimiter,
  validateBody(loginSchema),
  asyncHandler(async (req, res) => {
    const { account, password } = req.body;
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const result = await AuthService.userLogin(account, password, ip);
    sendUserSession(req, res, result);
  }),
);

router.post(
  /**
   * @openapi
   * /auth/refresh:
   *   post:
   *     summary: 刷新访问令牌
   *     tags: [Auth]
   *     responses:
   *       200:
   *         description: 成功，返回新的 access token
   */
  '/refresh',
  requireAjax,
  asyncHandler(async (req, res) => {
    const refreshToken = userRefreshToken(req);
    if (!refreshToken) {
      if (!nativeSession(req)) clearRefreshCookie(res, 'USER');
      throw new AppError(401, 'Refresh token missing', 'UNAUTHORIZED');
    }

    try {
      const result = await AuthService.userRefreshToken(refreshToken);
      sendUserSession(req, res, result);
    } catch (error) {
      if (!nativeSession(req) && error instanceof AppError && error.statusCode === 401) clearRefreshCookie(res, 'USER');
      throw error;
    }
  }),
);

router.post(
  '/logout',
  requireAjax,
  asyncHandler(async (req, res) => {
    const refreshToken = userRefreshToken(req);
    if (!nativeSession(req)) {
      clearRefreshCookie(res, 'USER');
      if (process.env.UAC_ISSUER) setLoginPrompt(res, 'USER', true);
    }
    const result = await AuthService.userLogout(refreshToken);
    res.set('Cache-Control', 'no-store');
    res.json(success(result));
  }),
);

router.post(
  /**
   * @openapi
   * /auth/send-register-code:
   *   post:
   *     summary: 发送注册验证码
   *     tags: [Auth]
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [email]
   *             properties:
   *               email: { type: string, format: email }
   *     responses:
   *       200:
   *         description: 成功
   */
  '/send-register-code',
  authLimiter,
  validateBody(sendRegisterCodeSchema),
  asyncHandler(async (req, res) => {
    const result = await AuthService.sendRegisterCode(req.body.email);
    res.json(success(result));
  }),
);

router.post(
  /**
   * @openapi
   * /auth/register:
   *   post:
   *     summary: 用户注册
   *     tags: [Auth]
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [email, name, password, verificationCode]
   *             properties:
   *               email: { type: string, format: email }
   *               name: { type: string }
   *               password: { type: string, minLength: 6 }
   *               verificationCode: { type: string }
   *     responses:
   *       200:
   *         description: 成功
   */
  '/register',
  authLimiter,
  validateBody(registerSchema),
  asyncHandler(async (req, res) => {
    const { email, name, password, verificationCode } = req.body;
    const session = await AuthService.userRegister(
      email, name, password, verificationCode, req.ip || req.socket?.remoteAddress || 'unknown',
    );
    sendUserSession(req, res, session);
  }),
);

router.post(
  /**
   * @openapi
   * /auth/forgot-password:
   *   post:
   *     summary: 发送密码重置邮件
   *     tags: [Auth]
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [email]
   *             properties:
   *               email: { type: string, format: email }
   *     responses:
   *       200:
   *         description: 成功
   */
  '/forgot-password',
  authLimiter,
  validateBody(forgotPasswordSchema),
  asyncHandler(async (req, res) => {
    const result = await AuthService.forgotPassword(req.body.email);
    res.json(success(result));
  }),
);

router.post(
  /**
   * @openapi
   * /auth/verify-reset-code:
   *   post:
   *     summary: 验证重置验证码并设置新密码
   *     tags: [Auth]
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [email, code, newPassword]
   *             properties:
   *               email: { type: string, format: email }
   *               code: { type: string, description: 6位验证码 }
   *               newPassword: { type: string, minLength: 6 }
   *     responses:
   *       200:
   *         description: 成功
   */
  '/verify-reset-code',
  authLimiter,
  validateBody(verifyResetCodeSchema),
  asyncHandler(async (req, res) => {
    const { email, code, newPassword } = req.body;
    const result = await AuthService.verifyResetCode(email, code, newPassword);
    if (!nativeSession(req)) clearRefreshCookie(res, 'USER');
    res.set('Cache-Control', 'no-store');
    res.json(success(result));
  }),
);

router.post(
  /**
   * @openapi
   * /auth/reset-password:
   *   post:
   *     summary: 已登录用户修改密码
   *     tags: [Auth]
   *     security:
   *       - bearerAuth: []
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [oldPassword, newPassword]
   *             properties:
   *               oldPassword: { type: string, minLength: 6 }
   *               newPassword: { type: string, minLength: 6 }
   *     responses:
   *       200:
   *         description: 成功
   */
  '/reset-password',
  userAuth,
  validateBody(resetPasswordSchema),
  asyncHandler(async (req, res) => {
    const { oldPassword, newPassword } = req.body;
    const result = await AuthService.resetPassword(req.user!.id, oldPassword, newPassword);
    if (!nativeSession(req)) clearRefreshCookie(res, 'USER');
    res.set('Cache-Control', 'no-store');
    res.json(success(result));
  }),
);

router.get(
  /**
   * @openapi
   * /auth/me:
   *   get:
   *     summary: 获取当前用户信息
   *     tags: [Auth]
   *     security:
   *       - bearerAuth: []
   *     responses:
   *       200:
   *         description: 成功
   */
  '/me',
  userAuth,
  asyncHandler(async (req, res) => {
    const result = await AuthService.getMe(req.user!);
    res.json(success(result));
  }),
);

router.put(
  /**
   * @openapi
   * /auth/profile:
   *   put:
   *     summary: 更新用户资料
   *     tags: [Auth]
   *     security:
   *       - bearerAuth: []
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             properties:
   *               name: { type: string, minLength: 1, maxLength: 50 }
   *     responses:
   *       200:
   *         description: 成功
   */
  '/profile',
  userAuth,
  validateBody(updateProfileSchema),
  asyncHandler(async (req, res) => {
    const result = await AuthService.updateProfile(req.user!.id, req.body);
    res.json(success(result));
  }),
);

export default router;
