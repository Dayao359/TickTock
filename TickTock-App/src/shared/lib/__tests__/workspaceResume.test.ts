import { renderHook } from '@testing-library/react-native';
import { resetWorkspaceMemory, resumeTab, useViewState, useWorkspaceResume } from '../workspaceResume';
import { getResumePoint, setResumePoint } from '../storage';
import { useUIStore } from '@/state/ui/useUIStore';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  usePathname: () => '/tasks',
  useRouter: () => ({ push: mockPush }),
}));
jest.mock('../storage', () => ({ getResumePoint: jest.fn(), setResumePoint: jest.fn() }));
jest.mock('@/state/auth/useAuthStore', () => ({
  useAuthStore: { subscribe: () => jest.fn() },
}));

beforeEach(() => {
  jest.clearAllMocks();
  resetWorkspaceMemory();
  useUIStore.setState({ hasStartPagePreference: false, hasTaskStartPreference: false });
});

async function resume(filter: string, path: string) {
  jest.mocked(getResumePoint).mockResolvedValueOnce(JSON.stringify({
    userId: 'demo', tab: 'tasks', reason: 'update', filter, path,
  }));
  expect(await resumeTab('demo', 'focus')).toBe('tasks');
  expect(setResumePoint).toHaveBeenCalledWith(null);
  renderHook(useWorkspaceResume);
}

test('legacy completed-task links reopen the same task over Today', async () => {
  await resume('done', '/filter/done/task-123');
  expect(useViewState.getState().filter).toBe('today');
  expect(mockPush).toHaveBeenCalledWith('/filter/today/task-123');
});

test('trash resumes as a task tab', async () => {
  await resume('trash', '/tasks');
  expect(useViewState.getState().filter).toBe('trash');
  expect(mockPush).not.toHaveBeenCalled();
});

test('the old standalone trash route resumes in the pager without pushing a screen', async () => {
  await resume('lists', '/trash');
  expect(useViewState.getState().filter).toBe('trash');
  expect(mockPush).not.toHaveBeenCalled();
});

test('an explicit startup preference overrides the old trash route after backgrounding', async () => {
  useUIStore.setState({ hasTaskStartPreference: true, taskStart: 'lists' });
  jest.mocked(getResumePoint).mockResolvedValueOnce(JSON.stringify({
    userId: 'demo', tab: 'tasks', reason: 'background', filter: 'today', path: '/trash',
  }));
  expect(await resumeTab('demo', 'focus')).toBe('tasks');
  renderHook(useWorkspaceResume);
  expect(useViewState.getState().filter).toBe('lists');
  expect(mockPush).not.toHaveBeenCalled();
});

test('a task opened from directory search resumes over Lists without opening its group', async () => {
  await resume('lists', '/filter/lists/task-123');
  expect(useViewState.getState().filter).toBe('lists');
  expect(useViewState.getState().listId).toBeUndefined();
  expect(mockPush).toHaveBeenCalledWith('/filter/lists/task-123');
});
