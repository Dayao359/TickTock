import { Router } from 'express';
import { success } from '../../utils/response';
import { parsePagination } from '../../utils/pagination';
import { asyncHandler } from '../../utils/asyncHandler';
import { TaskService } from '../../services/taskService';

const router = Router();

router.get(
  /**
   * @openapi
   * /admin/tasks:
   *   get:
   *     summary: 获取所有任务列表
   *     tags: [Admin Tasks]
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
   *         name: search
   *         schema:
   *           type: string
   *         description: 搜索关键词
   *       - in: query
   *         name: status
   *         schema:
   *           type: string
   *         description: 任务状态筛选
   *       - in: query
   *         name: priority
   *         schema:
   *           type: string
   *         description: 优先级筛选
   *     responses:
   *       200:
   *         description: 返回任务列表（分页）
   */
  '/',
  asyncHandler(async (req, res) => {
    const { skip, take, page, pageSize } = parsePagination(req.query);
    const result = await TaskService.adminListTasks(skip, take, page, pageSize, req.query);
    res.json(success(result.data, { total: result.total, page: result.page }));
  }),
);

router.delete(
  /**
   * @openapi
   * /admin/tasks/{id}:
   *   delete:
   *     summary: 删除任务
   *     tags: [Admin Tasks]
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: path
   *         name: id
   *         required: true
   *         schema:
   *           type: string
   *         description: 任务ID
   *     responses:
   *       200:
   *         description: 删除成功
   */
  '/:id',
  asyncHandler(async (req, res) => {
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const result = await TaskService.adminDeleteTask(req.admin!.id, req.admin!.email, req.params.id as string, ip);
    res.json(success(result));
  }),
);

export default router;
