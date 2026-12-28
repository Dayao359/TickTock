import { act, renderHook } from '@testing-library/react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useWorkspaceStore } from '@/state/workspace/useWorkspaceStore';
import { normalizeTask } from '@/shared/lib/taskUtils';
import { tasksApi } from '../api/tasksApi';
import { useAgendaCompletion } from './AgendaCompletion';

jest.mock('react-native-reanimated', () => ({ useReducedMotion: jest.fn() }));
jest.mock('react-native-worklets', () => ({ scheduleOnRN: jest.fn() }));
jest.mock('../api/tasksApi', () => ({ tasksApi: { update: jest.fn() } }));

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useReducedMotion).mockReturnValue(false);
  const tasks = ['a', 'b'].map(id => normalizeTask({ id, date: '2026-12-21' }));
  useWorkspaceStore.setState({ tasks });
  jest.mocked(tasksApi.update).mockResolvedValue({ success: true, data: tasks[0] });
});

test('persists immediately, ignores a second press and finishes concurrent exits independently', () => {
  const { result } = renderHook(useAgendaCompletion);
  act(() => {
    result.current.complete('a');
    result.current.complete('a');
    result.current.complete('b');
  });
  expect(tasksApi.update).toHaveBeenCalledTimes(2);
  expect(tasksApi.update).toHaveBeenCalledWith('a', { completed: true });
  expect(useWorkspaceStore.getState().tasks.every(task => task.completed)).toBe(true);
  expect(result.current.leaving).toEqual(new Set(['a', 'b']));
  act(() => result.current.release('b'));
  expect(result.current.leaving).toEqual(new Set(['a']));
  act(() => result.current.release('a'));
  expect(result.current.leaving.size).toBe(0);
});

test('reduced motion skips the retained row without skipping the task update', () => {
  jest.mocked(useReducedMotion).mockReturnValue(true);
  const { result } = renderHook(useAgendaCompletion);
  act(() => { result.current.complete('a'); });
  expect(result.current.leaving.size).toBe(0);
  expect(tasksApi.update).toHaveBeenCalledWith('a', { completed: true });
});

test('retaining a row for an external undoable action does not persist a second time', () => {
  const { result } = renderHook(useAgendaCompletion);
  act(() => result.current.retain('a'));
  expect(result.current.leaving).toEqual(new Set(['a']));
  expect(tasksApi.update).not.toHaveBeenCalled();
});
