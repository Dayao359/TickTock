import { act, render } from '@testing-library/react-native';
import { AppState, Keyboard, Platform, type AppStateStatus } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';
import type { BottomTabsProps } from './BottomTabs';
import BottomTabs from './BottomTabs.native';

const mockMount = jest.fn();
const mockOptions = jest.fn();
jest.mock('react-native-liquid-tabs', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  return {
    FloatingTabBar(options: { activeIndex: number }) {
      const { activeIndex } = options;
      mockOptions(options);
      // Count actual new surfaces, not re-renders of an existing bar.
      React.useState(() => mockMount(activeIndex));
      return null;
    },
  };
});
jest.mock('@/state/ui/useUIStore', () => ({ useUIStore: () => false }));

const originalPlatform = Platform.OS;
const originalState = AppState.currentState;
const removeAppState = jest.fn();
const removeKeyboard = jest.fn();
let change: (state: AppStateStatus) => void;
let hideKeyboard: () => void;
function shared<T>(value: T): SharedValue<T> {
  return { value, get: () => value, set: jest.fn(), addListener: jest.fn(), removeListener: jest.fn(), modify: jest.fn() };
}
const props: BottomTabsProps = {
  activeTab: 'countdown', onTabPress: jest.fn(), blurTarget: { current: null },
  position: shared(3), tint: shared(0),
  pagerGesture: shared<BottomTabsProps['pagerGesture']['value']>({ position: 3, dragging: false }),
  onScrubStart: jest.fn(), onScrub: jest.fn(), onScrubEnd: jest.fn(),
};

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  Platform.OS = 'android';
  AppState.currentState = 'active';
  jest.spyOn(global, 'cancelAnimationFrame');
  jest.spyOn(AppState, 'addEventListener').mockImplementation((name, listener) => {
    expect(name).toBe('change');
    change = listener as typeof change;
    return { remove: removeAppState };
  });
  jest.spyOn(Keyboard, 'isVisible').mockReturnValue(false);
  jest.spyOn(Keyboard, 'addListener').mockImplementation((name, listener) => {
    expect(name).toBe('keyboardDidHide');
    hideKeyboard = listener as typeof hideKeyboard;
    return { remove: () => removeKeyboard() } as ReturnType<typeof Keyboard.addListener>;
  });
});

afterEach(() => {
  Platform.OS = originalPlatform;
  AppState.currentState = originalState;
  jest.restoreAllMocks();
  jest.useRealTimers();
});

function nextFrame() {
  act(() => { jest.advanceTimersByTime(32); });
}

test('the lens receives all five theme colours without keyboard travel', () => {
  render(<BottomTabs {...props} />);
  expect(mockOptions).toHaveBeenCalledWith(expect.objectContaining({
    activeColors: ['#2563EB', '#9333EA', '#EA580C', '#16A34A', '#0891B2'],
    hideOnKeyboard: false,
  }));
});

test('only a real Android resume remounts the bar and preserves the selected tab', () => {
  render(<BottomTabs {...props} />);
  change('active');
  change('active');
  nextFrame();
  expect(mockMount.mock.calls).toEqual([[3]]);
  change('background');
  change('active');
  change('active');
  expect(mockMount).toHaveBeenCalledTimes(1);
  nextFrame();
  change('active');
  nextFrame();
  expect(mockMount.mock.calls).toEqual([[3], [3]]);
  expect(props.onTabPress).not.toHaveBeenCalled();
});

test('returning to the background cancels a pending frame until the next resume', () => {
  render(<BottomTabs {...props} />);
  change('background');
  change('active');
  change('background');
  expect(cancelAnimationFrame).toHaveBeenCalledTimes(1);
  nextFrame();
  expect(mockMount).toHaveBeenCalledTimes(1);
  change('active');
  nextFrame();
  expect(mockMount).toHaveBeenCalledTimes(2);
});

test('a visible keyboard defers the remount until it hides, even if it opens during the frame', () => {
  render(<BottomTabs {...props} />);
  change('background');
  jest.mocked(Keyboard.isVisible).mockReturnValue(true);
  change('active');
  nextFrame();
  expect(mockMount).toHaveBeenCalledTimes(1);
  jest.mocked(Keyboard.isVisible).mockReturnValue(false);
  hideKeyboard();
  jest.mocked(Keyboard.isVisible).mockReturnValue(true);
  nextFrame();
  expect(mockMount).toHaveBeenCalledTimes(1);
  jest.mocked(Keyboard.isVisible).mockReturnValue(false);
  hideKeyboard();
  nextFrame();
  hideKeyboard();
  nextFrame();
  expect(mockMount).toHaveBeenCalledTimes(2);
});

test('unmount releases both subscriptions and cancels the queued frame', () => {
  const view = render(<BottomTabs {...props} />);
  change('background');
  change('active');
  view.unmount();
  expect(removeAppState).toHaveBeenCalledTimes(1);
  expect(removeKeyboard).toHaveBeenCalledTimes(1);
  expect(cancelAnimationFrame).toHaveBeenCalledTimes(1);
});

test('iOS leaves surface lifecycle management to the system', () => {
  Platform.OS = 'ios';
  render(<BottomTabs {...props} />);
  expect(AppState.addEventListener).not.toHaveBeenCalled();
  expect(Keyboard.addListener).not.toHaveBeenCalled();
});
