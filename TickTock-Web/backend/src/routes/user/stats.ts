import { Router } from 'express';
import { success } from '../../utils/response';
import { userAuth } from '../../middleware/userAuth';
import { asyncHandler } from '../../utils/asyncHandler';
import { UserStatsService } from '../../services/userStatsService';

const router = Router();
router.use(userAuth);

router.get(
  /**
   * @openapi
   * /stats:
   *   get:
   *     summary: 获取用户统计数据
   *     tags: [Stats]
   *     security:
   *       - bearerAuth: []
   *     responses:
   *       200:
   *         description: 成功
   */
  '/',
  asyncHandler(async (req, res) => {
    const result = await UserStatsService.getStats(req.user!.id, req.query.days === '30' ? 30 : 7);
    res.json(success(result));
  }),
);

export default router;
