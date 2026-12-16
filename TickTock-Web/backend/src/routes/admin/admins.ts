import { Router } from 'express';
import { success } from '../../utils/response';
import { asyncHandler } from '../../utils/asyncHandler';
import { validateBody } from '../../middleware/validateBody';
import { createAdminSchema, updateAdminSchema } from '../../validators/admin';
import { AdminService } from '../../services/adminService';

const router = Router();

router.get(
  /**
   * @openapi
   * /admin/admins:
   *   get:
   *     summary: 获取管理员列表
   *     tags: [Admin Admins]
   *     security:
   *       - bearerAuth: []
   *     responses:
   *       200:
   *         description: 返回管理员列表
   */
  '/',
  asyncHandler(async (req, res) => {
    const result = await AdminService.listAdmins(req.admin!.role);
    res.json(success(result));
  }),
);

router.post(
  /**
   * @openapi
   * /admin/admins:
   *   post:
   *     summary: 创建管理员
   *     tags: [Admin Admins]
   *     security:
   *       - bearerAuth: []
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [email, name]
   *             properties:
   *               email:
   *                 type: string
   *                 format: email
   *                 description: 管理员邮箱
   *               name:
   *                 type: string
   *                 description: 管理员名称
   *               password:
   *                 type: string
   *                 description: 密码（最少6位）
   *               role:
   *                 type: string
   *                 enum: [SUPER, NORMAL]
   *                 description: 管理员角色
   *     responses:
   *       200:
   *         description: 创建成功
   */
  '/',
  validateBody(createAdminSchema),
  asyncHandler(async (req, res) => {
    const ip = req.ip || 'unknown';
    const result = await AdminService.createAdmin(req.admin!.id, req.admin!.email, req.admin!.role, req.body, ip);
    res.json(success(result));
  }),
);

router.put(
  /**
   * @openapi
   * /admin/admins/{id}:
   *   put:
   *     summary: 更新管理员信息
   *     tags: [Admin Admins]
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: path
   *         name: id
   *         required: true
   *         schema:
   *           type: string
   *         description: 管理员ID
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             properties:
   *               name:
   *                 type: string
   *                 description: 管理员名称
   *               role:
   *                 type: string
   *                 enum: [SUPER, NORMAL]
   *                 description: 管理员角色
   *               status:
   *                 type: string
   *                 enum: [ACTIVE, DISABLED]
   *                 description: 管理员状态
   *               password:
   *                 type: string
   *                 description: 新密码（最少6位）
   *     responses:
   *       200:
   *         description: 更新成功
   */
  '/:id',
  validateBody(updateAdminSchema),
  asyncHandler(async (req, res) => {
    const ip = req.ip || 'unknown';
    const result = await AdminService.updateAdmin(
      req.admin!.id,
      req.admin!.email,
      req.admin!.role,
      req.params.id as string,
      req.body,
      ip,
    );
    res.json(success(result));
  }),
);

router.delete(
  /**
   * @openapi
   * /admin/admins/{id}:
   *   delete:
   *     summary: 删除管理员
   *     tags: [Admin Admins]
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: path
   *         name: id
   *         required: true
   *         schema:
   *           type: string
   *         description: 管理员ID
   *     responses:
   *       200:
   *         description: 删除成功
   */
  '/:id',
  asyncHandler(async (req, res) => {
    const ip = req.ip || 'unknown';
    const result = await AdminService.deleteAdmin(
      req.admin!.id,
      req.admin!.email,
      req.admin!.role,
      req.params.id as string,
      ip,
    );
    res.json(success(result));
  }),
);

export default router;
