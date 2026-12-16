import { Router } from 'express';
import { success } from '../../utils/response';
import { validateBody } from '../../middleware/validateBody';
import { updateSettingsSchema } from '../../validators/settings';
import { asyncHandler } from '../../utils/asyncHandler';
import { SettingsService } from '../../services/settingsService';

const router = Router();

router.get(
  /**
   * @openapi
   * /admin/settings:
   *   get:
   *     summary: 获取系统设置
   *     tags: [Admin Settings]
   *     security:
   *       - bearerAuth: []
   *     responses:
   *       200:
   *         description: 返回系统设置
   */
  '/',
  asyncHandler(async (req, res) => {
    const result = await SettingsService.getConfig();
    res.json(success(result));
  }),
);

router.put(
  /**
   * @openapi
   * /admin/settings:
   *   put:
   *     summary: 更新系统设置
   *     tags: [Admin Settings]
   *     security:
   *       - bearerAuth: []
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             properties:
   *               defaultGroups:
   *                 type: array
   *                 items:
   *                   type: string
   *                 description: 默认分组列表
   *               focusWorkDuration:
   *                 type: integer
   *                 minimum: 1
   *                 description: 专注工作时长（分钟）
   *               focusShortBreak:
   *                 type: integer
   *                 minimum: 1
   *                 description: 短休息时长（分钟）
   *               focusLongBreak:
   *                 type: integer
   *                 minimum: 1
   *                 description: 长休息时长（分钟）
   *               trashAutoClearDays:
   *                 type: integer
   *                 minimum: 1
   *                 description: 回收站自动清理天数
   *     responses:
   *       200:
   *         description: 更新成功
   */
  '/',
  validateBody(updateSettingsSchema),
  asyncHandler(async (req, res) => {
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const result = await SettingsService.updateConfig(req.admin!.id, req.admin!.email, req.admin!.role, req.body, ip);
    res.json(success(result));
  }),
);

export default router;
