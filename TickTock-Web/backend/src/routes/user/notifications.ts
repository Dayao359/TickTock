import { Router } from 'express';
import { success } from '../../utils/response';
import { parsePagination } from '../../utils/pagination';
import { userAuth } from '../../middleware/userAuth';
import { asyncHandler } from '../../utils/asyncHandler';
import { NotificationService } from '../../services/notificationService';

const router = Router();
router.use(userAuth);

router.get(
  /**
   * @openapi
   * /notifications:
   *   get:
   *     summary: 获取用户通知列表（分页）
   *     tags: [Notifications]
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: query
   *         name: page
   *         schema: { type: integer, minimum: 1, default: 1 }
   *       - in: query
   *         name: pageSize
   *         schema: { type: integer, minimum: 1, maximum: 100, default: 100 }
   *     responses:
   *       200:
   *         description: 成功
   */
  '/',
  asyncHandler(async (req, res) => {
    const { skip, take, page, pageSize } = parsePagination(req.query, { pageSize: 100, maxPageSize: 100 });
    const result = await NotificationService.listNotifications(req.user!.id, skip, take, page, pageSize);
    res.json(success(result));
  }),
);

router.put(
  /**
   * @openapi
   * /notifications/{id}/read:
   *   put:
   *     summary: 标记通知为已读
   *     tags: [Notifications]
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
  '/:id/read',
  asyncHandler(async (req, res) => {
    const result = await NotificationService.markRead(req.user!.id, req.params.id as string);
    res.json(success(result));
  }),
);

router.delete(
  /**
   * @openapi
   * /notifications/all:
   *   delete:
   *     summary: 删除所有通知
   *     tags: [Notifications]
   *     security:
   *       - bearerAuth: []
   *     responses:
   *       200:
   *         description: 成功
   */
  '/all',
  asyncHandler(async (req, res) => {
    const result = await NotificationService.deleteAll(req.user!.id);
    res.json(success(result));
  }),
);

export default router;
