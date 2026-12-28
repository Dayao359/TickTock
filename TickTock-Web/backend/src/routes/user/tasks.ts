import { Router } from 'express';
import { z } from 'zod';
import { success } from '../../utils/response';
import { parsePagination } from '../../utils/pagination';
import { userAuth } from '../../middleware/userAuth';
import { asyncHandler } from '../../utils/asyncHandler';
import { validateBody } from '../../middleware/validateBody';
import { createTaskSchema, updateTaskSchema } from '../../validators/task';
import { TaskService } from '../../services/taskService';

const router = Router();
router.use(userAuth);
router.put('/reorder', validateBody(z.object({taskIds:z.array(z.string().min(1)).max(10000)})), asyncHandler(async(req,res)=>{
  const ids=[...new Set<string>(req.body.taskIds)],userId=req.user!.id;
  await TaskService.reorder(userId,ids);
  res.json(success({}));
}));

const exportTasksSchema = z.object({
  format: z.enum(['json', 'csv']).default('json'),
});

const importTasksSchema = z.object({
  format: z.enum(['json', 'csv']),
  content: z.string().min(1),
});

router.get(
  /**
   * @openapi
   * /tasks:
   *   get:
   *     summary: 获取当前用户任务列表（分页）
   *     tags: [Tasks]
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: query
   *         name: page
   *         schema: { type: integer, minimum: 1, default: 1 }
   *       - in: query
   *         name: includeDeleted
   *         schema: { type: boolean, default: false }
   *         description: 包含当前用户回收站内的任务
   *       - in: query
   *         name: pageSize
   *         schema: { type: integer, minimum: 1, maximum: 200, default: 100 }
   *     responses:
   *       200:
   *         description: 成功
   */
  '/',
  asyncHandler(async (req, res) => {
    const { skip, take, page, pageSize } = parsePagination(req.query, { pageSize: 100, maxPageSize: 200 });
    const result = await TaskService.listTasks(req.user!.id, skip, take, page, pageSize, req.query.includeDeleted === 'true');
    res.json(success(result));
  }),
);

router.get(
  /**
   * @openapi
   * /tasks/export:
   *   get:
   *     summary: 导出当前用户任务
   *     tags: [Tasks]
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: query
   *         name: format
   *         schema:
   *           type: string
   *           enum: [json, csv]
   *           default: json
   *     responses:
   *       200:
   *         description: 成功
   */
  '/export',
  asyncHandler(async (req, res) => {
    const parsed = exportTasksSchema.parse(req.query);
    const result = await TaskService.exportTasks(req.user!.id, parsed.format);
    res.json(success(result));
  }),
);

router.post(
  /**
   * @openapi
   * /tasks/import:
   *   post:
   *     summary: 导入任务（CSV/JSON）
   *     tags: [Tasks]
   *     security:
   *       - bearerAuth: []
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [format, content]
   *             properties:
   *               format:
   *                 type: string
   *                 enum: [json, csv]
   *               content:
   *                 type: string
   *     responses:
   *       200:
   *         description: 成功
   */
  '/import',
  validateBody(importTasksSchema),
  asyncHandler(async (req, res) => {
    const result = await TaskService.importTasks(req.user!.id, req.body.format, req.body.content);
    res.json(success(result));
  }),
);

router.get(
  /**
   * @openapi
   * /tasks/search:
   *   get:
   *     summary: 搜索任务
   *     tags: [Tasks]
   *     security:
   *       - bearerAuth: []
   *     parameters:
   *       - in: query
   *         name: keyword
   *         required: true
   *         schema: { type: string }
   *         description: 搜索关键词
   *       - in: query
   *         name: page
   *         schema: { type: integer, minimum: 1, default: 1 }
   *       - in: query
   *         name: pageSize
   *         schema: { type: integer, minimum: 1, default: 20 }
   *     responses:
   *       200:
   *         description: 成功
   */
  '/search',
  asyncHandler(async (req, res) => {
    const keyword = (req.query.keyword as string) || '';
    if (!keyword.trim()) {
      res.json(success({ data: [], total: 0, page: 1, pageSize: 20 }));
      return;
    }
    const { skip, take, page, pageSize } = parsePagination(req.query);
    const result = await TaskService.searchTasks(req.user!.id, keyword.trim(), skip, take, page, pageSize);
    res.json(success(result));
  }),
);

router.post(
  /**
   * @openapi
   * /tasks:
   *   post:
   *     summary: 创建任务
   *     tags: [Tasks]
   *     security:
   *       - bearerAuth: []
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [title]
   *             properties:
   *               title: { type: string, minLength: 1, maxLength: 200 }
   *               content: { type: string, maxLength: 10000, nullable: true }
   *               date: { type: string, description: "YYYY-MM-DD", nullable: true }
   *               priority: { type: string, enum: [HIGH, MEDIUM, LOW, NONE] }
   *               repeat: { type: string, enum: [NONE, DAILY, WEEKDAY, WEEKLY, MONTHLY, YEARLY, COMPLETION] }
   *               repeatInterval: { type: integer, minimum: 1, maximum: 365, default: 7 }
   *               repeatUnit: { type: string, enum: [day, week, month, year], default: day }
   *               repeatMonth: { type: integer, minimum: 1, maximum: 12, nullable: true }
   *               legalWorkday: { type: boolean, default: false }
   *               restPolicy: { type: string, enum: [none, previous, next, skip], default: none }
   *               reminder: { type: string, nullable: true }
   *               tags: { type: array, items: { type: string }, nullable: true }
   *               subtasks: { type: array, items: {}, nullable: true }
   *               groupId: { type: string, nullable: true }
   *     responses:
   *       200:
   *         description: 成功
   */
  '/',
  validateBody(createTaskSchema),
  asyncHandler(async (req, res) => {
    const result = await TaskService.createTask(req.user!.id, req.body);
    res.json(success(result));
  }),
);

router.put(
  /**
   * @openapi
   * /tasks/{id}:
   *   put:
   *     summary: 更新任务
   *     tags: [Tasks]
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
   *               content: { type: string, maxLength: 10000, nullable: true }
   *               date: { type: string, description: "YYYY-MM-DD", nullable: true }
   *               priority: { type: string, enum: [HIGH, MEDIUM, LOW, NONE] }
   *               completed: { type: boolean }
   *               completedAt: { type: string, format: date-time, nullable: true }
   *               undoRepeat:
   *                 type: object
   *                 description: 取消完成时传回本次创建下一期的 repeatCreated，与 keepNextOccurrence 互斥
   *                 required: [id, createdAt]
   *                 properties:
   *                   id: { type: string }
   *                   createdAt: { type: string, format: date-time }
   *               keepNextOccurrence: { type: boolean, enum: [true], description: 取消完成时保留下一期 }
   *               deleted: { type: boolean }
   *               pinned: { type: boolean }
   *               repeat: { type: string, enum: [NONE, DAILY, WEEKDAY, WEEKLY, MONTHLY, YEARLY, COMPLETION] }
   *               repeatInterval: { type: integer, minimum: 1, maximum: 365 }
   *               repeatUnit: { type: string, enum: [day, week, month, year] }
   *               repeatMonth: { type: integer, minimum: 1, maximum: 12, nullable: true }
   *               legalWorkday: { type: boolean }
   *               restPolicy: { type: string, enum: [none, previous, next, skip] }
   *               reminder: { type: string, nullable: true }
   *               reminderFired: { type: boolean }
   *               tags: { type: array, items: { type: string }, nullable: true }
   *               subtasks: { type: array, items: {}, nullable: true }
   *               groupId: { type: string, nullable: true }
   *     responses:
   *       200:
   *         description: 本次新建下一期时 data.repeatCreated 包含 id 和 createdAt，撤销结果 data.repeatUndo 为 removed 或 preserved
   */
  '/:id',
  validateBody(updateTaskSchema),
  asyncHandler(async (req, res) => {
    const result = await TaskService.updateTask(req.user!.id, req.params.id as string, req.body);
    res.json(success(result));
  }),
);

router.delete(
  /**
   * @openapi
   * /tasks/{id}:
   *   delete:
   *     summary: 删除任务（软删除）
   *     tags: [Tasks]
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
    const result = await TaskService.deleteTask(req.user!.id, req.params.id as string);
    res.json(success(result));
  }),
);

export default router;
