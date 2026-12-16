import { Router } from 'express';
import usersRouter from './users';
import tasksRouter from './tasks';
import groupsRouter from './groups';
import announcementsRouter from './announcements';
import logsRouter from './logs';
import statsRouter from './stats';
import settingsRouter from './settings';
import adminsRouter from './admins';

// 注意: 实际挂载时，应确保 adminAuth 中间件被应用，这里我们假设它在最外层 router/index.ts 或 src/index.ts 中处理。
// 因为我们在实现 W3_Worker 的路由层，我们默认 req.admin 已由 W2 的中间件注入。

const router = Router();

router.use('/users', usersRouter);
router.use('/tasks', tasksRouter);
router.use('/groups', groupsRouter);
router.use('/announcements', announcementsRouter);
router.use('/logs', logsRouter);
router.use('/stats', statsRouter);
router.use('/settings', settingsRouter);
router.use('/admins', adminsRouter);

export default router;
