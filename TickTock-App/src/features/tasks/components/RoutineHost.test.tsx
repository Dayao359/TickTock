import { useContext } from 'react';
import { Text } from 'react-native';
import { act, fireEventAsync, render } from '@testing-library/react-native';
import { normalizeTask } from '@/shared/lib/taskUtils';
import { useWorkspaceStore } from '@/state/workspace/useWorkspaceStore';
import { RoutineContext } from '../routines';
import RoutineHost from './RoutineHost';

const mockData = new Map<string, string>();
let mockDay = '2026-12-28';
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 24, bottom: 24 }) }));
jest.mock('react-native-reanimated', () => ({
  __esModule: true, default: jest.requireActual('react-native'),
  useSharedValue: (value: unknown) => jest.requireActual('react').useRef({ value }).current,
  useAnimatedStyle: () => ({}), useReducedMotion: () => true,
}));
jest.mock('react-native-worklets', () => ({ scheduleOnRN: (fn: () => void) => fn() }));
jest.mock('../useDailyPlan', () => ({ taskStorage: () => ({
  getItem: (key: string) => mockData.get(key) ?? null,
  setItem: (key: string, value: string) => mockData.set(key, value),
}) }));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'instance' }));
jest.mock('@/shared/components/ui/MotionWindow', () => ({
  MotionModal: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('@/shared/lib/taskUtils', () => ({
  ...jest.requireActual('@/shared/lib/taskUtils'), getTodayStr: () => mockDay,
}));
jest.mock('@expo/vector-icons/Ionicons', () => () => null);
jest.mock('@/shared/components/ui/Toast', () => ({ showToast: jest.fn() }));

const anchor = { currentTarget: { measureInWindow: (measure: (...args: number[]) => void) => measure(280, 260, 44, 44) } };
function Open() {
  const context = useContext(RoutineContext);
  return context && <Text onPress={() => context.open({ kind: 'library' })}>open</Text>;
}

test('starting today, remounting without the task, changing day and switching profiles', async () => {
  const addTask = jest.fn(async () => normalizeTask({ id: 'new' }));
  useWorkspaceStore.setState({ hydrated: true, addTask, groups: [], tasks: [] });
  const show = async (owner: string) => {
    const view = render(<RoutineHost owner={owner} today={mockDay} reveal={jest.fn()}><Open /></RoutineHost>);
    await act(async () => {});
    return view;
  };
  const first = await show('local.first');
  expect(addTask).not.toHaveBeenCalled();
  await fireEventAsync.press(first.getByText('open'));
  await fireEventAsync.press(first.getByLabelText('更多操作 晨间例程'), anchor);
  await fireEventAsync.press(first.getByText('开启每日例程'));
  expect(addTask).toHaveBeenCalledTimes(1);
  first.unmount();
  const again = await show('local.first');
  expect(addTask).toHaveBeenCalledTimes(1);
  await fireEventAsync.press(again.getByText('open'));
  await fireEventAsync.press(again.getByText('晨间例程'));
  await fireEventAsync.changeText(again.getByDisplayValue('喝一杯温水'), '喝水');
  await fireEventAsync.press(again.getByText('保存模板'));
  expect(addTask).toHaveBeenCalledTimes(1);
  again.unmount();
  mockDay = '2026-12-29';
  (await show('account.second')).unmount();
  expect(addTask).toHaveBeenCalledTimes(1);
  (await show('local.first')).unmount();
  expect(addTask).toHaveBeenCalledTimes(2);
  expect(addTask).toHaveBeenLastCalledWith('晨间例程', null, expect.objectContaining({
    date: mockDay, subtasks: expect.arrayContaining([expect.objectContaining({ title: '喝水', completed: false })]),
  }));
});

async function openLibrary(owner: string) {
  const addTask = jest.fn(async () => normalizeTask({ id: 'new' }));
  useWorkspaceStore.setState({ hydrated: true, addTask, groups: [], tasks: [] });
  const view = render(<RoutineHost owner={owner} today={mockDay} reveal={jest.fn()}><Open /></RoutineHost>);
  await act(async () => {});
  await fireEventAsync.press(view.getByText('open'));
  return { view, addTask };
}

test('row edits by default, menu creates a copy and deletes only after confirmation', async () => {
  const { view, addTask } = await openLibrary('row.actions');
  expect(view.getByLabelText('编辑模板 旅行清单')).toHaveStyle({ flex: 1, paddingVertical: 12 });
  await fireEventAsync.press(view.getByText('旅行清单'));
  expect(view.getByText('编辑模板')).toBeTruthy();
  expect(addTask).not.toHaveBeenCalled();
  await fireEventAsync.press(view.getByText('取消'));
  await fireEventAsync.press(view.getByLabelText('更多操作 旅行清单'), anchor);
  await fireEventAsync.press(view.getByText('创建任务'));
  expect(addTask).toHaveBeenCalledWith('旅行清单', null, expect.objectContaining({ subtasks: expect.any(Array) }));
  await fireEventAsync.press(view.getByText('open'));
  await fireEventAsync.press(view.getByLabelText('更多操作 旅行清单'), anchor);
  expect(view.getByRole('button', { name: '创建任务' })).toHaveStyle({ flexDirection: 'row', alignItems: 'center' });
  await fireEventAsync.press(view.getByText('删除'));
  expect(view.getByText('删除模板？')).toBeTruthy();
  await fireEventAsync.press(view.getByText('删除'));
  expect(view.queryByText('旅行清单')).toBeNull();
  expect(addTask).toHaveBeenCalledTimes(1);
});

test('last field stays usable, inserting in the middle preserves order', async () => {
  const { view } = await openLibrary('fields');
  await fireEventAsync.press(view.getByText('新建模板'));
  await fireEventAsync.changeText(view.getByLabelText('模板名称'), '出门');
  const fill = (value: string) => fireEventAsync.changeText(view.getByDisplayValue(''), value);
  await fill('临时');
  await fireEventAsync.press(view.getByLabelText('删除步骤 1'));
  await fill('钥匙');
  await fireEventAsync.press(view.getByLabelText('添加步骤 1'));
  await fill('关门');
  await fireEventAsync.press(view.getByLabelText('添加步骤 1'));
  await fill('手机');
  await fireEventAsync.press(view.getByText('保存模板'));
  expect(JSON.parse(mockData.get('tasks.routines.v1.fields')!).at(-1).steps).toEqual(['钥匙', '手机', '关门']);
});

test('clicking a daily row after removal does not recreate it', async () => {
  const { view, addTask } = await openLibrary('no.refill');
  await fireEventAsync.press(view.getByLabelText('更多操作 晨间例程'), anchor);
  await fireEventAsync.press(view.getByText('开启每日例程'));
  await fireEventAsync.press(view.getByText('open'));
  await fireEventAsync.press(view.getByLabelText('更多操作 晨间例程'), anchor);
  await fireEventAsync.press(view.getByText('查看今日任务'));
  expect(addTask).toHaveBeenCalledTimes(1);
});
