import { Router } from 'express';
import { success } from '../../utils/response';
import { parsePagination } from '../../utils/pagination';
import { validateBody } from '../../middleware/validateBody';
import { createAnnouncementSchema, updateAnnouncementSchema } from '../../validators/announcement';
import { asyncHandler } from '../../utils/asyncHandler';
import { AnnouncementService } from '../../services/announcementService';

const router = Router();

router.get(
  /**
   * @openapi
   * /admin/announcements:
   *   get:
   *     summary: 获取公告列表
   *     tags: [Admin Announcements]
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
   *     responses:
   *       200:
   *         description: 返回公告列表（分页）
   */
  '/',
  asyncHandler(async (req, res) => {
    const { skip, take, page, pageSize } = parsePagination(req.query);
    const result = await AnnouncementService.adminListAnnouncements(skip, take, page, pageSize);
    res.json(success(result.data, { total: result.total, page: result.page }));
  }),
);

router.post(
  /**
   * @openapi
   * /admin/announcements:
   *   post:
   *     summary: 创建公告
   *     tags: [Admin Announcements]
   *     security:
   *       - bearerAuth: []
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [title, content]
   *             properties:
   *               title:
   *                 type: string
   *                 description: 公告标题（最多200字）
   *               content:
   *                 type: string
   *                 description: 公告内容
   *               targetUserIds:
   *                 type: array
   *                 items:
   *                   type: string
   *                 nullable: true
   *                 description: 目标用户ID列表（为空则全体用户）
   *               status:
   *                 type: string
   *                 enum: [DRAFT, PUBLISHED]
   *                 description: 公告状态
   *     responses:
   *       200:
   *         description: 创建成功
   */
  '/',
  validateBody(createAnnouncementSchema),
  asyncHandler(async (req, res) => {
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const result = await AnnouncementService.createAnnouncement(req.admin!.id, req.admin!.email, req.body, ip);
    res.json(success(result));
  }),
);

router.put(
  /**
   * @openapi
   * /admin/announcements/{id}:
   *   put:
   *     summary: 更新公告
   *     tags: [Admin Announcements]
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: path
   *         name: id
   *         required: true
   *         schema:
   *           type: string
   *         description: 公告ID
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             properties:
   *               title:
   *                 type: string
   *                 description: 公告标题（最多200字）
   *               content:
   *                 type: string
   *                 description: 公告内容
   *               targetUserIds:
   *                 type: array
   *                 items:
   *                   type: string
   *                 nullable: true
   *                 description: 目标用户ID列表
   *     responses:
   *       200:
   *         description: 更新成功
   */
  '/:id',
  validateBody(updateAnnouncementSchema),
  asyncHandler(async (req, res) => {
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const result = await AnnouncementService.updateAnnouncement(
      req.admin!.id,
      req.admin!.email,
      req.params.id as string,
      req.body,
      ip,
    );
    res.json(success(result));
  }),
);

router.put(
  /**
   * @openapi
   * /admin/announcements/{id}/publish:
   *   put:
   *     summary: 发布公告
   *     tags: [Admin Announcements]
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: path
   *         name: id
   *         required: true
   *         schema:
   *           type: string
   *         description: 公告ID
   *     responses:
   *       200:
   *         description: 发布成功
   */
  '/:id/publish',
  asyncHandler(async (req, res) => {
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const result = await AnnouncementService.publishAnnouncement(
      req.admin!.id,
      req.admin!.email,
      req.params.id as string,
      ip,
    );
    res.json(success(result));
  }),
);

router.put(
  /**
   * @openapi
   * /admin/announcements/{id}/offline:
   *   put:
   *     summary: 下线公告
   *     tags: [Admin Announcements]
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: path
   *         name: id
   *         required: true
   *         schema:
   *           type: string
   *         description: 公告ID
   *     responses:
   *       200:
   *         description: 下线成功
   */
  '/:id/offline',
  asyncHandler(async (req, res) => {
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const result = await AnnouncementService.offlineAnnouncement(
      req.admin!.id,
      req.admin!.email,
      req.params.id as string,
      ip,
    );
    res.json(success(result));
  }),
);

router.delete(
  /**
   * @openapi
   * /admin/announcements/{id}:
   *   delete:
   *     summary: 删除公告
   *     tags: [Admin Announcements]
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: path
   *         name: id
   *         required: true
   *         schema:
   *           type: string
   *         description: 公告ID
   *     responses:
   *       200:
   *         description: 删除成功
   */
  '/:id',
  asyncHandler(async (req, res) => {
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const result = await AnnouncementService.deleteAnnouncement(
      req.admin!.id,
      req.admin!.email,
      req.params.id as string,
      ip,
    );
    res.json(success(result));
  }),
);

export default router;
