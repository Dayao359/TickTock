import { Router } from 'express';
import { success } from '../../utils/response';
import { userAuth } from '../../middleware/userAuth';
import { asyncHandler } from '../../utils/asyncHandler';
import { AnnouncementService } from '../../services/announcementService';

const router = Router();
router.use(userAuth);

router.get(
  /**
   * @openapi
   * /announcements:
   *   get:
   *     summary: 获取已发布的公告列表
   *     tags: [Announcements]
   *     security:
   *       - bearerAuth: []
   *     responses:
   *       200:
   *         description: 成功
   */
  '/',
  asyncHandler(async (req, res) => {
    const result = await AnnouncementService.listUserAnnouncements(req.user!.id);
    res.json(success(result));
  }),
);

export default router;
