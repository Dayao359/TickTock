import { Router } from 'express';
import { success } from '../../utils/response';
import { asyncHandler } from '../../utils/asyncHandler';
import { StatsService } from '../../services/statsService';

const router = Router();

router.get(
  /**
   * @openapi
   * /admin/stats:
   *   get:
   *     summary: 获取仪表盘统计数据
   *     tags: [Admin Stats]
   *     security:
   *       - bearerAuth: []
   *     responses:
   *       200:
   *         description: 返回仪表盘统计数据
   */
  '/',
  asyncHandler(async (req, res) => {
    const result = await StatsService.getDashboardStats();
    res.json(success(result));
  }),
);

router.get(
  /**
   * @openapi
   * /admin/stats/users-trend:
   *   get:
   *     summary: 获取用户增长趋势
   *     tags: [Admin Stats]
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: query
   *         name: days
   *         schema:
   *           type: integer
   *         description: 统计天数
   *     responses:
   *       200:
   *         description: 返回用户增长趋势数据
   */
  '/users-trend',
  asyncHandler(async (req, res) => {
    const result = await StatsService.getUsersTrend(req.query.days);
    res.json(success(result));
  }),
);

router.get(
  /**
   * @openapi
   * /admin/stats/tasks-trend:
   *   get:
   *     summary: 获取任务增长趋势
   *     tags: [Admin Stats]
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: query
   *         name: days
   *         schema:
   *           type: integer
   *         description: 统计天数
   *     responses:
   *       200:
   *         description: 返回任务增长趋势数据
   */
  '/tasks-trend',
  asyncHandler(async (req, res) => {
    const result = await StatsService.getTasksTrend(req.query.days);
    res.json(success(result));
  }),
);

router.get(
  /**
   * @openapi
   * /admin/stats/top-users:
   *   get:
   *     summary: 获取最活跃用户排行
   *     tags: [Admin Stats]
   *     security:
   *       - bearerAuth: []
   *     responses:
   *       200:
   *         description: 返回最活跃用户列表
   */
  '/top-users',
  asyncHandler(async (req, res) => {
    const result = await StatsService.getTopUsers();
    res.json(success(result));
  }),
);

export default router;
