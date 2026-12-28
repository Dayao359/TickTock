import { notifyWorkspace } from '../realtime/workspace';
import { Router } from 'express';
import uacRoutes from './uac';
import mobileUpdates from './mobileUpdates';
import { WORK_CALENDARS } from '../utils/workCalendar';
import localSync from './user/localSync';
import adminAuthRoutes from './admin/auth';
import adminRoutes from './admin/index';
import { adminAuth } from '../middleware/adminAuth';
import userAuthRoutes from './user/auth';
import userTasksRoutes from './user/tasks';
import userGroupsRoutes from './user/groups';
import userFocusSessionsRoutes from './user/focusSessions';
import userCountdownEventsRoutes from './user/countdownEvents';
import userNotificationsRoutes from './user/notifications';
import userAnnouncementsRoutes from './user/announcements';
import userStatsRoutes from './user/stats';
import userTagsRoutes from './user/tags';
import userHabitRoutes from './user/habits';
import { userAuth } from '../middleware/userAuth';

const router = Router();
router.use('/auth/uac', uacRoutes);
router.use((req, res, next) => {
  const localCredentials = /^\/(?:admin\/)?auth\/(?:login|register|send-register-code|forgot-password|verify-reset-code|reset-password)\/?$/i;
  if (process.env.UAC_ISSUER && req.method === 'POST' && (localCredentials.test(req.path) || /^\/admin\/users\/[^/]+\/reset-password\/?$/i.test(req.path))) {
    res.status(409).json({ success: false, error: { code: 'UAC_REQUIRED', message: '请使用 UAC 统一登录。旧版 App 请先更新。' } });
    return;
  }
  next();
});
router.use('/mobile-updates', mobileUpdates);
router.get('/work-calendar', (_req, res) => {
  res.set('Cache-Control', 'public, max-age=3600').json({
    calendars: WORK_CALENDARS, completionRepeat: true, repeatUndoPolicy: true,
  });
});

// 管理后台认证路由（公开）
router.use('/admin/auth', adminAuthRoutes);

// 管理后台业务路由（需 adminAuth）
router.use('/admin', adminAuth, adminRoutes);

// 用户端认证路由（公开）
router.use(notifyWorkspace);
router.use('/auth', userAuthRoutes);

// 用户端业务路由（需 userAuth，已在各子路由内部验证）
router.use('/local-sync', userAuth, localSync);
router.use('/tasks', userTasksRoutes);
router.use('/groups', userGroupsRoutes);
router.use('/focus-sessions', userFocusSessionsRoutes);
router.use('/countdown-events', userCountdownEventsRoutes);
router.use('/habits', userAuth, userHabitRoutes);
router.use('/notifications', userNotificationsRoutes);
router.use('/announcements', userAnnouncementsRoutes);
router.use('/stats', userStatsRoutes);
router.use('/tags', userTagsRoutes);

export default router;
