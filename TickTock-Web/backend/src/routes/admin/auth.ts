import { Router } from 'express';
import { z } from 'zod';
import { validateBody } from '../../middleware/validateBody';
import { authLimiter } from '../../middleware/rateLimiter';
import { success } from '../../utils/response';
import { asyncHandler } from '../../utils/asyncHandler';
import { AuthService } from '../../services/authService';
import { requireAjax } from '../../middleware/requireAjax';
import { AppError } from '../../utils/AppError';
import { setLoginPrompt, clearRefreshCookie, getRefreshCookie, setRefreshCookie } from '../../utils/refreshCookie';

const router = Router();

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

router.post(
  /**
   * @openapi
   * /admin/auth/login:
   *   post:
   *     summary: 管理员登录
   *     tags: [Admin Auth]
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [email, password]
   *             properties:
   *               email:
   *                 type: string
   *                 format: email
   *                 description: 管理员邮箱
   *               password:
   *                 type: string
   *                 description: 管理员密码
   *     responses:
   *       200:
   *         description: 登录成功，返回访问令牌并设置 HttpOnly 刷新 Cookie
   */
  '/login',
  authLimiter,
  validateBody(loginSchema),
  asyncHandler(async (req, res) => {
    const { email, password } = req.body;
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const result = await AuthService.adminLogin(email, password, ip);
    const { refreshToken, refreshExpiresAt, ...response } = result;
    setRefreshCookie(res, 'ADMIN', refreshToken, refreshExpiresAt);
    res.set('Cache-Control', 'no-store');
    res.json(success(response));
  }),
);

router.post(
  /**
   * @openapi
   * /admin/auth/refresh:
   *   post:
   *     summary: 刷新管理员访问令牌
   *     tags: [Admin Auth]
   *     responses:
   *       200:
   *         description: 刷新成功，返回新的访问令牌
   */
  '/refresh',
  requireAjax,
  asyncHandler(async (req, res) => {
    const refreshToken = getRefreshCookie(req, 'ADMIN');
    if (!refreshToken) {
      clearRefreshCookie(res, 'ADMIN');
      throw new AppError(401, 'Refresh token missing', 'UNAUTHORIZED');
    }

    try {
      const result = await AuthService.adminRefreshToken(refreshToken);
      setRefreshCookie(res, 'ADMIN', result.refreshToken, result.refreshExpiresAt);
      res.set('Cache-Control', 'no-store');
      res.json(success({ accessToken: result.accessToken, admin: result.admin }));
    } catch (error) {
      clearRefreshCookie(res, 'ADMIN');
      throw error;
    }
  }),
);

router.post(
  /**
   * @openapi
   * /admin/auth/logout:
   *   post:
   *     summary: 管理员登出
   *     tags: [Admin Auth]
   *     responses:
   *       200:
   *         description: 登出成功
   */
  '/logout',
  requireAjax,
  asyncHandler(async (req, res) => {
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const refreshToken = getRefreshCookie(req, 'ADMIN');
    clearRefreshCookie(res, 'ADMIN');
    if (process.env.UAC_ISSUER) setLoginPrompt(res, 'ADMIN', true);
    const result = await AuthService.adminLogout(refreshToken, ip);
    res.set('Cache-Control', 'no-store');
    res.json(success(result));
  }),
);

export default router;
