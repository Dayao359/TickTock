import { Router } from 'express';
import { success } from '../../utils/response';
import { userAuth } from '../../middleware/userAuth';
import { asyncHandler } from '../../utils/asyncHandler';
import { prisma } from '../../prisma';

const router = Router();
router.use(userAuth);

router.get(
  /**
   * @openapi
   * /tags:
   *   get:
   *     summary: 获取用户所有标签及数量
   *     tags: [Tags]
   *     security:
   *       - bearerAuth: []
   *     responses:
   *       200:
   *         description: 成功
   */
  '/',
  asyncHandler(async (req, res) => {
    const tasks = await prisma.task.findMany({
      where: { userId: req.user!.id, deleted: false, tags: { not: null } },
      select: { tags: true },
    });

    const tagCounts: Record<string, number> = {};
    for (const task of tasks) {
      if (!task.tags) continue;
      try {
        const parsed = JSON.parse(task.tags);
        if (Array.isArray(parsed)) {
          for (const tag of parsed) {
            if (typeof tag === 'string' && tag.trim()) {
              const t = tag.trim();
              tagCounts[t] = (tagCounts[t] || 0) + 1;
            }
          }
        }
      } catch {
        /* ignore malformed JSON */
      }
    }

    const tagList = Object.entries(tagCounts)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);

    res.json(success({ tags: tagList }));
  }),
);

router.get(
  /**
   * @openapi
   * /tags/{tagName}/tasks:
   *   get:
   *     summary: 按标签名获取任务列表
   *     tags: [Tags]
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: path
   *         name: tagName
   *         required: true
   *         schema: { type: string }
   *         description: 标签名称
   *     responses:
   *       200:
   *         description: 成功
   */
  '/:tagName/tasks',
  asyncHandler(async (req, res) => {
    const tagName = req.params.tagName as string;
    const tasks = await prisma.task.findMany({
      where: {
        userId: req.user!.id,
        deleted: false,
        tags: { contains: tagName },
      },
      include: { group: true },
      orderBy: { updatedAt: 'desc' },
    });

    // 精确过滤（contains 可能匹配子串）
    const filtered = tasks.filter((t) => {
      try {
        const parsed = JSON.parse(t.tags || '[]');
        return Array.isArray(parsed) && parsed.includes(tagName);
      } catch {
        return false;
      }
    });

    res.json(success({ data: filtered, total: filtered.length }));
  }),
);

export default router;
