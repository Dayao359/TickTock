import { act, fireEvent, fireEventAsync, render, screen } from '@testing-library/react-native';
import { BackHandler, Text } from 'react-native';
import { useState } from 'react';
import ListSlide from '../tasks/components/ListSlide';
import { useTaskControls } from '../tasks/components/TaskControls';
import { TaskOverlayOpen, useTaskBack } from '../tasks/components/taskBack';
import { ListBackGesture } from '@/shared/components/ui/ListBackGesture';
import { normalizeTask } from '@/shared/lib/taskUtils';
import { showToast } from '@/shared/components/ui/Toast';
import { confirmFocusPreferences } from '../focus/focusClock';
import { AiSheet } from './AiSheet';
import type { BatchEditor } from './batchEditor';
import { ensureCurrent, remotePlan, useAiSession } from './permissions';
import { parsePlan, type PlanItem } from './plan';

jest.mock('@react-navigation/native', () => ({ useIsFocused: () => true }));
jest.mock('expo-router', () => ({ useRouter: () => ({}), useFocusEffect: jest.requireActual('react').useEffect }));
jest.mock('@/shared/components/ui/ListBackGesture', () => ({ ListBackGesture: jest.fn(() => null) }));
jest.mock('../tasks/components/TaskActionDialog', () => () => null);
jest.mock('../focus/taskFocus', () => ({}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 0 }) }));
jest.mock('expo-blur', () => ({ BlurTargetView: jest.requireActual('react-native').View, BlurView: () => null }));
jest.mock('react-native-worklets', () => ({ scheduleOnRN: (fn: () => void) => fn() }));
jest.mock('@expo/vector-icons/Ionicons', () => () => null);
jest.mock('react-native-screen-transitions', () => ({ createBoundaryComponent: (element: unknown) => element }));
jest.mock('react-native-reanimated', () => ({
  __esModule: true, default: jest.requireActual('react-native'), Easing: { out: jest.fn() },
  useSharedValue: (value: number) => jest.requireActual('react').useRef({ value }).current,
  useAnimatedStyle: () => ({}), useDerivedValue: () => ({ value: 0 }), useReducedMotion: () => true,
  withTiming: (value: number) => value, cancelAnimation: jest.fn(),
}));
jest.mock('@/shared/components/navigation/useActionPop', () => ({}));
jest.mock('@/shared/components/ui/Toast', () => ({ showToast: jest.fn() }));
jest.mock('@/state/workspace/live', () => ({ refreshScreens: jest.fn() }));
jest.mock('@/shared/components/ui/BottomSheet', () => function MockSheet({ isOpen, children, footer }: {
  isOpen: boolean; children: React.ReactNode; footer?: React.ReactNode;
}) {
  return isOpen ? <>{children}{footer}</> : null;
});
jest.mock('./permissions', () => ({ ensureCurrent: jest.fn(), useAiSession: jest.fn(), remotePlan: jest.fn() }));
jest.mock('../focus/focusClock', () => {
  const clock = { options: jest.requireActual('../focus/focusModes').defaults, ready: true, timer: null };
  return {
    useFocusClock: Object.assign((selector: (state: typeof clock) => unknown) => selector(clock), { getState: () => clock }),
    confirmFocusPreferences: jest.fn(),
  };
});

// Drive real review controls and the real focus picker. Other editors expose their
// callbacks here so tests never create tasks, groups, habits or alarms.
type Editor = {
  batch?: BatchEditor;
  action?: { kind: string; title: string };
  initial?: { name?: string; title?: string; date?: string };
  onClose?: () => void;
};
const mockEditor = jest.fn(({ batch }: Editor) => batch?.header(false) ?? null);
jest.mock('../tasks/components/TaskInputDialog', () => (props: Editor) => mockEditor(props));
jest.mock('../countdown/components/HabitCards', () => ({ HabitForm: (props: Editor) => mockEditor(props) }));
jest.mock('../countdown/screens/NewCountdown', () => ({ CountdownEditor: (props: Editor) => mockEditor(props) }));
const editor = () => mockEditor.mock.calls[mockEditor.mock.calls.length - 1][0];
const several = '明天下午三点开会，专注45分钟，短休10分钟，每天喝水8次，再加个旅行倒计时';
const linked = '创建旅行清单，再往里面加一个明天订票的任务';
const single = '明天下午三点开会';
const session = { owner: 'local.test', epoch: 0, ready: true, busy: false, error: '', enabled: false, disabled: {} };
const origin = { x: 310, y: 50 };
const close = jest.fn();
const press = (label: string) => fireEventAsync.press(screen.getByLabelText(label));
const input = () => screen.getByLabelText('AI 指令');
const mount = () => render(<AiSheet open close={close} origin={origin} />);
async function preview(preset: string) {
  await press(preset);
  expect(input().props.value).toBe(preset);
  await press('帮我填写');
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useAiSession).mockReturnValue(session);
  jest.mocked(confirmFocusPreferences).mockResolvedValue(true);
});

it.each(['list', 'search', 'selection'])('Android back closes AI before the underlying %s', layer => {
  const listeners = new Set<() => boolean | null | undefined>();
  const subscription = jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_, handler) => {
    listeners.add(handler);
    return { remove: () => listeners.delete(handler) };
  });
  const leave = jest.fn();
  const native = () => jest.mocked(ListBackGesture).mock.calls.at(-1)![0];
  const task = normalizeTask({ id: 'trip', title: '预订车票' });
  const visible = layer === 'selection' ? '已选中车票' : layer === 'search' ? '搜索车票' : '旅行清单';
  function TaskPage() {
    const [query, setQuery] = useState(layer === 'search' ? '搜索车票' : '');
    const controls = useTaskControls({ active: true, rows: [task] });
    useTaskBack(!!query && !controls.blocked, () => setQuery(''));
    const page = <Text onLongPress={() => controls.start(task)}>
      {controls.selected?.has(task.id) ? '已选中车票' : query || '旅行清单'}
    </Text>;
    return <ListSlide active={layer !== 'search'} enabled={!controls.blocked}
      onBack={leave} directory={page} detail={page} />;
  }
  function Page({ show }: { show: boolean }) {
    const [closed, setClosed] = useState(false);
    const open = show && !closed;
    return <TaskOverlayOpen.Provider value={open}>
      <TaskPage />
      <AiSheet open={open} close={() => setClosed(true)} origin={origin} />
    </TaskOverlayOpen.Provider>;
  }
  try {
    const ui = render(<Page show={false} />);
    if (layer === 'selection') fireEvent(screen.getByText('旅行清单'), 'longPress');
    expect(screen.getByText(visible)).toBeTruthy();
    expect(native().enabled).toBe(layer === 'list');
    ui.rerender(<Page show />);
    expect(input()).toBeTruthy();
    expect(native().enabled).toBe(false);
    expect(listeners.size).toBe(1);
    act(() => { native().onCommit(); }); // A stale native callback must not close the list.
    act(() => { expect([...listeners][0]()).toBe(true); });
    expect(screen.queryByLabelText('AI 指令')).toBeNull();
    expect(screen.getByText(visible)).toBeTruthy();
    expect(leave).not.toHaveBeenCalled();
    expect(native().enabled).toBe(layer === 'list');
    expect(listeners.size).toBe(1);
    act(() => { expect([...listeners][0]()).toBe(true); });
    expect(leave).toHaveBeenCalledTimes(layer === 'list' ? 1 : 0);
    expect(screen.getByText('旅行清单')).toBeTruthy();
  } finally {
    subscription.mockRestore();
  }
});

it('starts empty, splits the sample, and cancels edits without losing the original plan', async () => {
  const ui = mount();
  expect(input().props.value).toBe('');
  expect(screen.getByLabelText('帮我填写')).toBeDisabled();
  await preview(several);
  expect(screen.getByText('已拆分 4 项')).toBeTruthy();
  expect(screen.getByText('专注 45 分钟 · 短休 10 分钟')).toBeTruthy();
  expect(screen.getByText('待补日期')).toBeTruthy();
  expect(mockEditor).not.toHaveBeenCalled();
  await press('修改指令');
  await fireEventAsync.changeText(input(), single);
  await press('取消');
  expect(screen.getByText(several)).toBeTruthy();
  await press('修改指令');
  expect(input().props.value).toBe(several);
  ui.rerender(<AiSheet open={false} close={close} origin={origin} />);
  ui.rerender(<AiSheet open close={close} origin={origin} />);
  expect(input().props.value).toBe('');
  expect(remotePlan).not.toHaveBeenCalled();
});

it('advances on a saved callback, ignores stale callbacks, and lets the user revisit skipped items', async () => {
  mount();
  await preview(several);
  await press('开始确认');
  expect(editor().action).toMatchObject({ kind: 'createTask', title: '开会' });
  const first = editor().batch!;
  await act(async () => { first.onSaved({ title: '部门会议' }); });
  expect(screen.getByText('第 2 / 4 项')).toBeTruthy();
  expect(screen.getByLabelText('专注时长（分钟）').props.accessibilityValue.now).toBe(45);
  expect(first.canSave()).toBe(false);
  await act(async () => { first.onSaved({ title: '迟到的结果' }); });
  await press('跳过当前项');
  expect(editor().initial).toMatchObject({ name: '喝水', count: 8 });
  await act(async () => { editor().batch!.onSaved({ title: '喝水' }); });
  expect(editor().initial).toMatchObject({ title: '旅行', date: '' });
  await press('跳过当前项');
  expect(screen.getByText('已保存 2 项')).toBeTruthy();
  expect(screen.getByText('跳过 2 项')).toBeTruthy();
  expect(screen.getByText('部门会议')).toBeTruthy();
  expect(confirmFocusPreferences).not.toHaveBeenCalled();
  await press('处理跳过项');
  expect(screen.getByText('第 2 / 4 项')).toBeTruthy();
  await press('确定');
  expect(confirmFocusPreferences).toHaveBeenCalledWith(expect.objectContaining({ work: 45, short: 10 }));
  expect(screen.getByText('第 4 / 4 项')).toBeTruthy();
  await act(async () => { editor().batch!.onSaved({ title: '旅行', date: '2030-01-01' }); });
  expect(screen.getByText('已保存 4 项')).toBeTruthy();
  expect(screen.queryByText('待补日期')).toBeNull();
  await press('完成');
  expect(close).toHaveBeenCalledTimes(1);
});

it('returns to the overview on cancel, leaves failed saves open, and confirms a partial exit', async () => {
  mount();
  await preview(several);
  await press('开始确认');
  await act(async () => { editor().batch!.onSaved({ title: '开会' }); });
  jest.mocked(confirmFocusPreferences).mockRejectedValueOnce(new Error('offline'));
  await press('确定');
  expect(showToast).toHaveBeenCalledWith('计时设置未保存，请重试。', 'error');
  expect(screen.getByText('第 2 / 4 项')).toBeTruthy();
  await press('取消');
  expect(screen.getByText('还有 3 项待确认')).toBeTruthy();
  expect(screen.queryByLabelText('修改指令')).toBeNull();
  await press('结束处理');
  expect(screen.getByText('已保存的 1 项会保留。将放弃 3 项未保存的内容。')).toBeTruthy();
  await press('继续确认');
  expect(close).not.toHaveBeenCalled();
  await press('关闭');
  await press('放弃剩余项');
  expect(close).toHaveBeenCalledTimes(1);
});

it('requires selection after skipping a list and uses the actual saved ID on a later visit', async () => {
  mount();
  await preview(linked);
  await press('开始确认');
  expect(editor().action).toMatchObject({ kind: 'createList', title: '旅行' });
  await press('跳过当前项');
  expect(editor().action).toMatchObject({ kind: 'createTask', title: '订票' });
  expect(editor().batch?.requireGroup).toBe(true);
  expect(editor().batch?.groupId).toBeUndefined();
  await press('返回总览');
  await fireEventAsync.press(screen.getByText('旅行'));
  await act(async () => { editor().batch!.onSaved({ title: '出行', groupId: 'saved-id' }); });
  expect(editor().batch).toMatchObject({ requireGroup: false, groupId: 'saved-id' });
  jest.mocked(ensureCurrent).mockImplementationOnce(() => { throw new Error('user switched'); });
  expect(editor().batch!.canSave()).toBe(false);
  expect(showToast).toHaveBeenCalledWith('用户或权限已变化，请重试。', 'error');
});

it('keeps single requests in the original editor without a review header', async () => {
  mount();
  await preview(single);
  expect(editor().action).toMatchObject({ kind: 'createTask', title: '开会', time: '15:00' });
  expect(editor().batch).toBeUndefined();
  expect(screen.queryByLabelText('跳过当前项')).toBeNull();
  await act(async () => { editor().onClose!(); });
  expect(close).toHaveBeenCalledTimes(1);
});

it('uses one provider call and never opens the blocked operation between two valid entries', async () => {
  const source = '明天下午三点开会，删除所有任务，每天喝水8次';
  jest.mocked(useAiSession).mockReturnValue({ ...session, enabled: true });
  jest.mocked(remotePlan).mockResolvedValueOnce(parsePlan(source));
  mount();
  await fireEventAsync.changeText(input(), source);
  await press('帮我填写');
  expect(screen.getByText('AI 暂不支持删除任务。')).toBeTruthy();
  await press('开始确认');
  expect(screen.getByText('第 1 / 3 项')).toBeTruthy();
  await press('跳过当前项');
  expect(screen.getByText('第 3 / 3 项')).toBeTruthy();
  await press('跳过当前项');
  expect(screen.getByText('跳过 2 项 · 不支持 1 项')).toBeTruthy();
  expect(remotePlan).toHaveBeenCalledTimes(1);
});

it('cancels a pending provider request and ignores its late response without clearing input', async () => {
  jest.mocked(useAiSession).mockReturnValue({ ...session, enabled: true });
  let respond!: (plan: PlanItem[]) => void;
  jest.mocked(remotePlan).mockReturnValueOnce(new Promise(resolve => { respond = resolve; }));
  mount();
  await press(linked);
  // The async press helper waits for the network promise, which must remain pending during cancellation.
  fireEvent.press(screen.getByLabelText('帮我填写'));
  expect(screen.getByLabelText('正在识别…')).toBeDisabled();
  await press('取消请求');
  expect(jest.mocked(remotePlan).mock.calls[0][2].aborted).toBe(true);
  await act(async () => { respond(parsePlan(linked)); });
  expect(input().props.value).toBe(linked);
  expect(screen.queryByLabelText('开始确认')).toBeNull();
  expect(close).not.toHaveBeenCalled();
});
