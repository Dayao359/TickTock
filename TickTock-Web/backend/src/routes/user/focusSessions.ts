import { Router } from 'express';
import { success } from '../../utils/response';
import { userAuth } from '../../middleware/userAuth';
import { asyncHandler } from '../../utils/asyncHandler';
import { validateBody } from '../../middleware/validateBody';
import { createFocusSessionSchema } from '../../validators/focusSession';
import { FocusSessionService } from '../../services/focusSessionService';
import { z } from 'zod';
import { AppError } from '../../utils/AppError';

const router = Router();
router.use(userAuth);

router.get('/summary', asyncHandler(async (req, res) => {
  const taskId = req.query.taskId;
  if (typeof taskId !== 'string' || !taskId.trim()) {
    res.status(400).json({ success: false, error: { message: '需要任务 ID' } });
    return;
  }
  res.json(success(await FocusSessionService.taskSummary(req.user!.id, taskId)));
}));

router.get(
  /**
   * @openapi
   * /focus-sessions:
   *   get:
   *     summary: 获取用户专注会话列表
   *     tags: [FocusSessions]
   *     security:
   *       - bearerAuth: []
   *     responses:
   *       200:
   *         description: 成功
   */
  '/',
  asyncHandler(async (req, res) => {
    const result = await FocusSessionService.listSessions(req.user!.id);
    res.json(success(result));
  }),
);

router.post(
  /**
   * @openapi
   * /focus-sessions:
   *   post:
   *     summary: 创建专注会话
   *     tags: [FocusSessions]
   *     security:
   *       - bearerAuth: []
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [startedAt, duration, completed]
   *             properties:
   *               taskId: { type: string, nullable: true, description: 关联的任务 ID }
   *               startedAt: { type: string, description: 开始时间 }
   *               duration: { type: integer, minimum: 1, description: 持续时长（秒） }
   *               completed: { type: boolean, description: 是否完成 }
   *     responses:
   *       200:
   *         description: 成功
   */
  '/',
  validateBody(createFocusSessionSchema),
  asyncHandler(async (req, res) => {
    const result = await FocusSessionService.createSession(req.user!.id, req.body);
    res.json(success(result));
  }),
);

router.put(
  '/:sessionId',
  validateBody(createFocusSessionSchema.extend({ accountId: z.string().min(1) })),
  asyncHandler(async (req, res) => {
    if (req.body.accountId !== req.user!.id) throw new AppError(409, '工作区已切换', 'ACCOUNT_CHANGED');
    const sessionId = z.string().uuid().safeParse(req.params.sessionId);
    if (!sessionId.success) throw new AppError(400, '无效的专注场次编号', 'INVALID_SESSION_ID');
    const session = await FocusSessionService.saveSession(req.user!.id, sessionId.data, req.body);
    res.json(success(session));
  }),
);

export default router;
