import { Router } from 'express';
import { success } from '../../utils/response';
import { parsePagination } from '../../utils/pagination';
import { asyncHandler } from '../../utils/asyncHandler';
import { LogService } from '../../services/logService';

const router = Router();

router.get(
  /**
   * @openapi
   * /admin/logs:
   *   get:
   *     summary: 获取操作日志列表
   *     tags: [Admin Logs]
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
   *         name: adminEmail
   *         schema:
   *           type: string
   *         description: 管理员邮箱筛选
   *       - in: query
   *         name: actionType
   *         schema:
   *           type: string
   *         description: 操作类型筛选
   *       - in: query
   *         name: search
   *         schema:
   *           type: string
   *         description: 搜索关键词
   *     responses:
   *       200:
   *         description: 返回操作日志列表（分页）
   */
  '/',
  asyncHandler(async (req, res) => {
    const { skip, take, page } = parsePagination(req.query);
    const { adminEmail, actionType, search } = req.query;
    const result = await LogService.listLogs(skip, take, page, {
      adminEmail: adminEmail as string,
      actionType: actionType as string,
      search: search as string,
    });
    res.json(success(result.data, { total: result.total, page: result.page }));
  }),
);

export default router;
