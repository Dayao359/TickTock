import { Router } from 'express';
import { success } from '../../utils/response';
import { parsePagination } from '../../utils/pagination';
import { asyncHandler } from '../../utils/asyncHandler';
import { validateBody } from '../../middleware/validateBody';
import { updateUserStatusSchema, batchUserSchema, resetUserPasswordSchema } from '../../validators/admin';
import { UserService } from '../../services/userService';

const router = Router();

router.get(
  /**
   * @openapi
   * /admin/users:
   *   get:
   *     summary: 获取用户列表
   *     tags: [Admin Users]
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: query
   *         name: page
   *         schema:
   *           type: integer
   *         description: 页码
   *       - in: query
   *         name: pageSize
   *         schema:
   *           type: integer
   *         description: 每页数量
   *       - in: query
   *         name: search
   *         schema:
   *           type: string
   *         description: 搜索关键词
   *       - in: query
   *         name: status
   *         schema:
   *           type: string
   *           enum: [ACTIVE, PENDING, DISABLED]
   *         description: 用户状态筛选
   *     responses:
   *       200:
   *         description: 返回用户列表（分页）
   */
  '/',
  asyncHandler(async (req, res) => {
    const { skip, take, page } = parsePagination(req.query);
    const { search, status } = req.query;
    const result = await UserService.listUsers(skip, take, page, {
      search: search as string,
      status: status as string,
    });
    res.json(success(result.data, { total: result.total, page: result.page }));
  }),
);

router.get(
  /**
   * @openapi
   * /admin/users/{id}:
   *   get:
   *     summary: 获取用户详情
   *     tags: [Admin Users]
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: path
   *         name: id
   *         required: true
   *         schema:
   *           type: string
   *         description: 用户ID
   *     responses:
   *       200:
   *         description: 返回用户详情
   */
  '/:id',
  asyncHandler(async (req, res) => {
    const result = await UserService.getUser(req.params.id as string);
    res.json(success(result));
  }),
);

router.get(
  '/:id/tasks',
  asyncHandler(async (req, res) => {
    const result = await UserService.getUserTasks(req.params.id as string);
    res.json(success(result));
  }),
);

router.get(
  '/:id/logs',
  asyncHandler(async (req, res) => {
    const result = await UserService.getUserLogs(req.params.id as string);
    res.json(success(result));
  }),
);

router.put(
  /**
   * @openapi
   * /admin/users/{id}/status:
   *   put:
   *     summary: 更新用户状态
   *     tags: [Admin Users]
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: path
   *         name: id
   *         required: true
   *         schema:
   *           type: string
   *         description: 用户ID
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [status]
   *             properties:
   *               status:
   *                 type: string
   *                 enum: [ACTIVE, PENDING, DISABLED]
   *                 description: 用户状态
   *     responses:
   *       200:
   *         description: 状态更新成功
   */
  '/:id/status',
  validateBody(updateUserStatusSchema),
  asyncHandler(async (req, res) => {
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const result = await UserService.updateUserStatus(
      req.admin!.id,
      req.admin!.email,
      req.params.id as string,
      req.body.status,
      ip,
    );
    res.json(success(result));
  }),
);

router.post(
  /**
   * @openapi
   * /admin/users/{id}/reset-password:
   *   post:
   *     summary: 重置用户密码
   *     tags: [Admin Users]
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: path
   *         name: id
   *         required: true
   *         schema:
   *           type: string
   *         description: 用户ID
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [newPassword]
   *             properties:
   *               newPassword:
   *                 type: string
   *                 description: 新密码（去除首尾空白后至少 16 个字符，原文不超过 72 个 UTF-8 字节）
   *     responses:
   *       200:
   *         description: 密码重置成功
   */
  '/:id/reset-password',
  validateBody(resetUserPasswordSchema),
  asyncHandler(async (req, res) => {
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const result = await UserService.resetUserPassword(
      req.admin!.id,
      req.admin!.email,
      req.params.id as string,
      req.body.newPassword,
      ip,
    );
    res.json(success(result));
  }),
);

router.delete(
  /**
   * @openapi
   * /admin/users/{id}:
   *   delete:
   *     summary: 删除用户
   *     tags: [Admin Users]
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: path
   *         name: id
   *         required: true
   *         schema:
   *           type: string
   *         description: 用户ID
   *     responses:
   *       200:
   *         description: 删除成功
   */
  '/:id',
  asyncHandler(async (req, res) => {
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const result = await UserService.deleteUser(req.admin!.id, req.admin!.email, req.params.id as string, ip);
    res.json(success(result));
  }),
);

router.post(
  /**
   * @openapi
   * /admin/users/batch:
   *   post:
   *     summary: 批量用户操作
   *     tags: [Admin Users]
   *     security:
   *       - bearerAuth: []
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [ids, action]
   *             properties:
   *               ids:
   *                 type: array
   *                 items:
   *                   type: string
   *                 description: 用户ID列表
   *               action:
   *                 type: string
   *                 enum: [enable, disable, delete]
   *                 description: 批量操作类型
   *     responses:
   *       200:
   *         description: 批量操作成功
   */
  '/batch',
  validateBody(batchUserSchema),
  asyncHandler(async (req, res) => {
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const { ids, action } = req.body;
    const result = await UserService.batchUsers(req.admin!.id, req.admin!.email, ids, action, ip);
    res.json(success(result));
  }),
);

export default router;
