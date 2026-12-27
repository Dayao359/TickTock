import { render, fireEventAsync, waitFor } from '@testing-library/react-native';
import { habitsApi, type HabitCard } from '@/features/countdown/habits';
import { useWorkspaceStore } from '@/state/workspace/useWorkspaceStore';
import { apiClient } from '@/shared/api/client';
import { fetchPagedData } from '@/shared/api/pagination';
import { localDay, stamp } from '../analysis';
import StatsScreen from './StatsScreen';

jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => void) => jest.requireActual('react').useEffect(effect, [effect]),
}));
jest.mock('@expo/vector-icons/Ionicons', () => () => null);
jest.mock('@/shared/components/navigation/SwipeableTabPager', () => ({
  DetailHeader: jest.requireActual('react').createContext(() => {}),
  TabSwipeBoundary: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock(
  '@/shared/components/ui/BottomSheet',
  () =>
    function MockSheet({
      isOpen,
      children,
      footer,
    }: {
      isOpen: boolean;
      children: React.ReactNode;
      footer: React.ReactNode;
    }) {
      return isOpen ? (
        <>
          {children}
          {footer}
        </>
      ) : null;
    },
);
jest.mock('@/shared/components/ui/Toast', () => ({ showToast: jest.fn() }));
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  default: jest.requireActual('react-native'),
  useSharedValue: (value: number) => ({ value }),
  useAnimatedStyle: () => ({}),
  withTiming: (v: number) => v,
  useReducedMotion: () => false,
}));
jest.mock('@/features/countdown/habits', () => ({
  habitsApi: { list: jest.fn(), undo: jest.fn() },
}));
jest.mock('@/shared/api/client', () => ({ apiClient: { get: jest.fn() } }));
jest.mock('@/shared/api/pagination', () => ({ fetchPagedData: jest.fn() }));
const now = localDay();
const habit: HabitCard = {
  id: 'drink',
  name: '喝水',
  color: '#447DC3',
  icon: 'water-outline',
  countMode: 'daily',
  targetCount: 4,
  targetDays: 100,
  dayMode: 'cumulative',
  timeZone: 'UTC',
  reward: '',
  today: stamp(now),
  lastEntryId: 'latest',
  history: [
    { day: stamp(now), count: 2 },
    { day: stamp(now - 1), count: 4 },
  ],
  todayCount: 2,
  totalCount: 6,
  days: 1,
  claimedAt: null,
  completedAt: null,
};
beforeEach(() => {
  jest.clearAllMocks();
  useWorkspaceStore.setState({ tasks: [], hydrated: true });
  jest.mocked(habitsApi.list).mockResolvedValue({ success: true, data: [habit] });
  jest.mocked(fetchPagedData).mockResolvedValue([]);
});
test('period switches keep the heatmap and trend panel mounted', async () => {
  const v = render(<StatsScreen />);
  const heatmap = await v.findByText('近 53 周热力图');
  const trend = v.getByText('效率趋势');
  for (const preset of ['每月', '今日', '每周', '今日']) {
    await fireEventAsync.press(v.getByText(preset));
    expect(v.getByText('近 53 周热力图')).toBe(heatmap);
    expect(v.getByText('效率趋势')).toBe(trend);
  }
  await fireEventAsync.press(v.getByText('专注分析'));
  const detail = v.getByText('任务投入时长');
  await fireEventAsync.press(v.getByText('每月'));
  expect(v.getByText('任务投入时长')).toBe(detail);
});
test('heatmap is independent of presets and month view, history undo requires confirmation and refreshes', async () => {
  const v = render(<StatsScreen />);
  expect(await v.findByText('今日 2/4 次')).toBeTruthy();
  const tap = (s: string) => fireEventAsync.press(v.getByText(s));
  await tap('每月');
  expect(v.getByText('近 53 周热力图')).toBeTruthy();
  await tap('月历');
  expect(v.getByText(stamp(now))).toBeTruthy();
  await fireEventAsync.press(v.getByLabelText('关闭'));
  await tap('习惯达标率');
  await tap('月度趋势');
  await tap('习惯强度');
  expect(v.getByText('1 / 1 = 100%')).toBeTruthy();
  await fireEventAsync.press(v.getByLabelText('关闭'));
  await tap('打卡记录');
  await tap('撤销最近一次打卡');
  expect(habitsApi.undo).not.toHaveBeenCalled();
  jest.mocked(habitsApi.undo).mockResolvedValue({
    success: true,
    data: { ...habit, todayCount: 1, history: [{ day: stamp(now), count: 1 }, habit.history[1]] },
  });
  await tap('确认撤销');
  expect(habitsApi.undo).toHaveBeenCalledWith('drink', 'latest');
  await fireEventAsync.press(v.getByLabelText('关闭'));
  expect(v.getByText('今日 1/4 次')).toBeTruthy();
});
test('custom dates require both ends and only custom shows the date row', async () => {
  const v = render(<StatsScreen />);
  await v.findByText('效率趋势');
  await fireEventAsync.press(v.getByText('自定义'));
  await fireEventAsync.press(v.getByLabelText(stamp(now)));
  expect(v.getByText('确定')).toBeDisabled();
  await fireEventAsync.press(v.getByLabelText(stamp(now)));
  await fireEventAsync.press(v.getByText(/确定.*1 天/));
  expect(v.getByText(/–.*1 天/)).toBeTruthy();
  await fireEventAsync.press(v.getByText('每周'));
  expect(v.queryByText(/–.*1 天/)).toBeNull();
});
test('a capped account list is replaced by the complete history with matching portable task IDs', async () => {
  const session = { startedAt: new Date().toISOString(), duration: 60, taskId: 'portable' };
  jest.mocked(fetchPagedData).mockResolvedValue(Array(100).fill(session));
  jest.mocked(apiClient.get).mockResolvedValue({
    data: {
      records: [
        { kind: 'tasks', id: 'portable', value: { title: 'Study' } },
        ...Array.from({ length: 105 }, () => ({ kind: 'focus-sessions', value: session })),
      ],
    },
  });
  const v = render(<StatsScreen />);
  await waitFor(() => expect(v.getByText('105 次专注')).toBeTruthy());
  await fireEventAsync.press(v.getByText('专注分析'));
  expect(v.getByText('Study')).toBeTruthy();
});
