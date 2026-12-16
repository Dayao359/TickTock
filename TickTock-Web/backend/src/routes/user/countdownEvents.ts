import { Router } from 'express';
import { success } from '../../utils/response';
import { userAuth } from '../../middleware/userAuth';
import { asyncHandler } from '../../utils/asyncHandler';
import { validateBody } from '../../middleware/validateBody';
import { createCountdownSchema, updateCountdownSchema } from '../../validators/countdown';
import { CountdownEventService } from '../../services/countdownEventService';

const router = Router();
router.use(userAuth);

router.get(
  /**
   * @openapi
   * /countdown-events:
   *   get:
   *     summary: 获取用户倒计时事件列表
   *     tags: [CountdownEvents]
   *     security:
   *       - bearerAuth: []
   *     responses:
   *       200:
   *         description: 成功
   */
  '/',
  asyncHandler(async (req, res) => {
    const result = await CountdownEventService.listEvents(req.user!.id);
    res.json(success(result));
  }),
);

router.post(
  /**
   * @openapi
   * /countdown-events:
   *   post:
   *     summary: 创建倒计时事件
   *     tags: [CountdownEvents]
   *     security:
   *       - bearerAuth: []
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [title, targetDate, color]
   *             properties:
   *               title: { type: string, minLength: 1, maxLength: 200 }
   *               targetDate: { type: string, description: 目标日期 }
   *               color: { type: string, minLength: 1, maxLength: 20 }
   *     responses:
   *       200:
   *         description: 成功
   */
  '/',
  validateBody(createCountdownSchema),
  asyncHandler(async (req, res) => {
    const result = await CountdownEventService.createEvent(req.user!.id, req.body);
    res.json(success(result));
  }),
);

router.put(
  /**
   * @openapi
   * /countdown-events/{id}:
   *   put:
   *     summary: 更新倒计时事件
   *     tags: [CountdownEvents]
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: path
   *         name: id
   *         required: true
   *         schema: { type: string }
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             properties:
   *               title: { type: string, minLength: 1, maxLength: 200 }
   *               targetDate: { type: string, description: 目标日期 }
   *               color: { type: string, minLength: 1, maxLength: 20 }
   *     responses:
   *       200:
   *         description: 成功
   */
  '/:id',
  validateBody(updateCountdownSchema),
  asyncHandler(async (req, res) => {
    const result = await CountdownEventService.updateEvent(req.user!.id, req.params.id as string, req.body);
    res.json(success(result));
  }),
);

router.delete(
  /**
   * @openapi
   * /countdown-events/{id}:
   *   delete:
   *     summary: 删除倒计时事件
   *     tags: [CountdownEvents]
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: path
   *         name: id
   *         required: true
   *         schema: { type: string }
   *     responses:
   *       200:
   *         description: 成功
   */
  '/:id',
  asyncHandler(async (req, res) => {
    const result = await CountdownEventService.deleteEvent(req.user!.id, req.params.id as string);
    res.json(success(result));
  }),
);

export default router;
