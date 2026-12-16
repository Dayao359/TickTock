import { Router } from 'express';
import { success } from '../../utils/response';
import { parsePagination } from '../../utils/pagination';
import { asyncHandler } from '../../utils/asyncHandler';
import { GroupService } from '../../services/groupService';

const router = Router();

router.get(
  /**
   * @openapi
   * /admin/groups:
   *   get:
   *     summary: 获取所有分组列表
   *     tags: [Admin Groups]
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
   *     responses:
   *       200:
   *         description: 返回分组列表（分页）
   */
  '/',
  asyncHandler(async (req, res) => {
    const { skip, take, page, pageSize } = parsePagination(req.query);
    const result = await GroupService.adminListGroups(skip, take, page, pageSize, req.query);
    res.json(success(result.data, { total: result.total, page: result.page }));
  }),
);

router.delete(
  /**
   * @openapi
   * /admin/groups/{id}:
   *   delete:
   *     summary: 删除分组
   *     tags: [Admin Groups]
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: path
   *         name: id
   *         required: true
   *         schema:
   *           type: string
   *         description: 分组ID
   *     responses:
   *       200:
   *         description: 删除成功
   */
  '/:id',
  asyncHandler(async (req, res) => {
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const result = await GroupService.adminDeleteGroup(req.admin!.id, req.admin!.email, req.params.id as string, ip);
    res.json(success(result));
  }),
);

export default router;
