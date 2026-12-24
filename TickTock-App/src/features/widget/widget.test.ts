import { scopedAccount } from '@/shared/config/server';
import { getPrivacyConsent } from '@/shared/lib/storage';
import { selection } from '@/features/local/database';
import { reconcileReminders } from '@/features/local/reminders';
import { widgetOwner, widgetRows } from './model';
import { completeWidgetTask } from './background';
import { todayWidget } from './native';
import { useAuthStore } from '@/state/auth/useAuthStore';
import { useWorkspaceStore } from '@/state/workspace/useWorkspaceStore';
import { localRequest } from '@/features/local/repository';
import { tasksApi } from '@/features/tasks/api/tasksApi';
import { fetchPagedData } from '@/shared/api/pagination';

jest.mock('./native', () => ({todayWidget: { finish: jest.fn(), refresh: jest.fn() }}));
jest.mock('@/state/auth/useAuthStore', () => ({useAuthStore: {getState: jest.fn()}}));
jest.mock('@/state/workspace/useWorkspaceStore', () => ({useWorkspaceStore: {getState: jest.fn()}}));
jest.mock('@/features/local/database', () => ({selection: jest.fn()}));
jest.mock('@/features/local/repository', () => ({localRequest: jest.fn()}));
jest.mock('@/features/tasks/api/tasksApi', () => ({tasksApi: {update: jest.fn()}}));
jest.mock('@/shared/api/pagination', () => ({fetchPagedData: jest.fn()}));
jest.mock('@/shared/lib/storage', () => ({getPrivacyConsent: jest.fn(), getAppLanguage: jest.fn().mockResolvedValue(null)}));
jest.mock('@/features/local/reminders', () => ({reconcileReminders: jest.fn()}));
jest.mock('@/shared/lib/taskUtils', () => ({getTodayStr: () => '2026-12-11', normalizeTask: (t: unknown) => t}));

const remoteOwner = 'account:' + scopedAccount('profile1');
const active = { privacyAccepted: true, loading: false, localId: 'profile1', isAuthenticated: false, user: {id:'profile1'} };
const task = {id:'t1', title:'周报', date:'2026-12-11', completed:false, deleted:false, pinned:false, priority:'none' as const, tags:[], groupId:'work'};
const state = useAuthStore.getState as jest.Mock;
const finish = todayWidget!.finish as jest.Mock;
const request = localRequest as jest.Mock;
beforeEach(() => {
  jest.clearAllMocks();
  request.mockReset();
  finish.mockResolvedValue(undefined);
  state.mockReturnValue(active);
  (useWorkspaceStore.getState as jest.Mock).mockReturnValue({reloadData: jest.fn()});
});

it('publishes every pending date and list, with stable pinned ordering and visible labels', () => {
  const sample = [task, {...task,id:'p',pinned:true}, {...task,id:'f',date:'2026-12-12'}, {...task,id:'x',completed:true}, {...task,id:'d',deleted:true}, {...task,id:'y',date:'2026-12-10'}];
  expect(widgetRows(sample).map(t=>t.id)).toEqual(['p','t1','f','y']);
  expect(widgetRows([{...task, tags:['_quadrant:q1','财务']}])[0]).toEqual({
    id:'t1',title:'周报',date:'2026-12-11',groupId:'work',tags:['财务'],color:'#EF4444',
  });
  expect(sample[0]).toBe(task);
});

it('separates a local profile and an online account even with the same id', async () => {
  expect(widgetOwner(active)).toBe('local:profile1');
  expect(widgetOwner({...active,localId:null,isAuthenticated:true})).toBe(remoteOwner);
  expect(widgetOwner({...active,privacyAccepted:false})).toBe('');
  await completeWidgetTask({owner:'account:profile1',id:'t1'});
  expect(request).not.toHaveBeenCalled();
  expect(tasksApi.update).not.toHaveBeenCalled();
  expect(finish).toHaveBeenCalledWith('account:profile1','t1',false);
});

it('completes from the desktop using the original local profile and an idempotent write', async () => {
  request.mockResolvedValueOnce({data:[task]}).mockResolvedValueOnce({success:true});
  await completeWidgetTask({owner:'local:profile1',id:'t1'});
  expect(request).toHaveBeenCalledWith('profile1','PUT','/tasks/t1',{completed:true});
  expect(finish).toHaveBeenCalledWith('local:profile1','t1',true);
});

it('uses the widget tap time and original day even if the JS job starts after midnight', async () => {
  const completedAt = '2026-12-10T15:59:59.995Z';
  const event = { id: 't1', completedMillis: Date.parse(completedAt), completedDay: '2026-12-10' };
  const original = { ...task, date: event.completedDay, repeat: 'completion' };
  const update = { completed: true, completedAt };
  request.mockResolvedValueOnce({ data: [original] }).mockResolvedValueOnce({ success: true });
  await completeWidgetTask({ ...event, owner: 'local:profile1' });
  expect(request).toHaveBeenCalledWith('profile1', 'PUT', '/tasks/t1', update);
  state.mockReturnValue({ ...active, localId: null, isAuthenticated: true });
  (fetchPagedData as jest.Mock).mockResolvedValueOnce([original]);
  (tasksApi.update as jest.Mock).mockResolvedValueOnce({ success: true });
  await completeWidgetTask({ ...event, owner: remoteOwner });
  expect(tasksApi.update).toHaveBeenCalledWith('t1', update);
});

it('removes a stale widget entry without completing a task rescheduled on another device', async () => {
  state.mockReturnValue({...active,localId:null,isAuthenticated:true});
  (fetchPagedData as jest.Mock).mockResolvedValue([{...task,date:'2026-12-12'}]);
  await completeWidgetTask({owner:remoteOwner,id:'t1'});
  expect(tasksApi.update).not.toHaveBeenCalled();
  expect(todayWidget!.refresh).toHaveBeenCalledWith(remoteOwner, JSON.stringify(widgetRows([{...task,date:'2026-12-12'}])));
  expect(finish).not.toHaveBeenCalled();
});

it('keeps a failed completion available to retry', async () => {
  request.mockResolvedValueOnce({data:[task]}).mockRejectedValueOnce(Error('unavailable'));
  await completeWidgetTask({owner:'local:profile1',id:'t1'});
  expect(finish).toHaveBeenCalledWith('local:profile1','t1',false);
});

it('schedules the next occurrence through the system reminder reconciler with the app closed', async () => {
  state.mockReturnValue({loading:true, privacyAccepted:false, isAuthenticated:false, localId:null, user:null});
  (getPrivacyConsent as jest.Mock).mockResolvedValue(true);
  (selection as jest.Mock).mockResolvedValue({mode:'local',id:'profile1'});
  const next = {...task,id:'next',date:'2026-12-18',reminder:'2026-12-18T08:00:00Z'};
  request.mockResolvedValueOnce({data:[task]}).mockResolvedValueOnce({success:true})
    .mockResolvedValueOnce({data:[{...task,completed:true},next]});
  await completeWidgetTask({owner:'local:profile1',id:'t1'});
  expect(reconcileReminders).toHaveBeenCalledWith('profile1',[{...task,completed:true},next]);
  expect(todayWidget!.refresh).toHaveBeenCalledWith('local:profile1',JSON.stringify(widgetRows([next])));
});

it.each([['group:work',true],['group:other',false],['all',true],['today',false]])(
  'rechecks the original widget view %s for overdue tasks before writing', async (scope, allowed) => {
    request.mockResolvedValueOnce({data:[{...task,date:'2026-12-05'}]}).mockResolvedValueOnce({success:true});
    await completeWidgetTask({owner: 'local:profile1', id: 't1', scope: String(scope)});
    const writes = request.mock.calls.filter(([,method]) => method === 'PUT');
    expect(writes.length).toBe(allowed ? 1 : 0);
  });
