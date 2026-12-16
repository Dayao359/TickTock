import { Router } from 'express';
import { success } from '../../utils/response';
import { userAuth } from '../../middleware/userAuth';
import { asyncHandler } from '../../utils/asyncHandler';
import { validateBody } from '../../middleware/validateBody';
import { createGroupSchema, updateGroupSchema } from '../../validators/group';
import { GroupService } from '../../services/groupService';

const router = Router();
router.use(userAuth);

router.get(
  /**
   * @openapi
   * /groups:
   *   get:
   *     summary: 获取用户任务分组列表
   *     tags: [Groups]
   *     security:
   *       - bearerAuth: []
   *     responses:
   *       200:
   *         description: 成功
   */
  '/',
  asyncHandler(async (req, res) => {
    const result = await GroupService.listGroups(req.user!.id);
    res.json(success(result));
  }),
);

router.post(
  /**
   * @openapi
   * /groups:
   *   post:
   *     summary: 创建任务分组
   *     tags: [Groups]
   *     security:
   *       - bearerAuth: []
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [label, color]
   *             properties:
   *               label: { type: string, minLength: 1, maxLength: 50 }
   *               color: { type: string, minLength: 1, maxLength: 20 }
   *     responses:
   *       200:
   *         description: 成功
   */
  '/',
  validateBody(createGroupSchema),
  asyncHandler(async (req, res) => {
    const result = await GroupService.createGroup(req.user!.id, req.body);
    res.json(success(result));
  }),
);

router.put(
  /**
   * @openapi
   * /groups/{id}:
   *   put:
   *     summary: 更新任务分组
   *     tags: [Groups]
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
   *               label: { type: string, minLength: 1, maxLength: 50 }
   *               color: { type: string, minLength: 1, maxLength: 20 }
   *     responses:
   *       200:
   *         description: 成功
   */
  '/:id',
  validateBody(updateGroupSchema),
  asyncHandler(async (req, res) => {
    const result = await GroupService.updateGroup(req.user!.id, req.params.id as string, req.body);
    res.json(success(result));
  }),
);

router.delete(
  /**
   * @openapi
   * /groups/{id}:
   *   delete:
   *     summary: 删除任务分组
   *     tags: [Groups]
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
    const result = await GroupService.deleteGroup(req.user!.id, req.params.id as string);
    res.json(success(result));
  }),
);

export default router;
