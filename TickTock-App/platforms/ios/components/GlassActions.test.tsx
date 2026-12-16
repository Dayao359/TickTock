import { createRef } from 'react';
import { Animated, View } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { impactAsync, selectionAsync } from 'expo-haptics';
import type { GlassActionsHandle } from '@/shared/components/ui/glassActionTypes';
import { GlassActions } from './GlassActions';
import { hitCapsule, positionCapsule } from './capsuleLayout';

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn().mockResolvedValue(undefined),
  selectionAsync: jest.fn().mockResolvedValue(undefined),
  ImpactFeedbackStyle: { Medium: 'medium' },
}));
jest.mock('react-native-reanimated', () => ({ useReducedMotion: () => true }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ left: 0, right: 0, top: 0, bottom: 0 }),
}));
jest.mock('react-native-screens', () => ({ FullWindowOverlay: jest.requireActual('react-native').View }));
jest.mock('expo-blur', () => ({ BlurView: jest.requireActual('react-native').View }));
jest.mock('@expo/vector-icons/Ionicons', () => () => null);

const menu = { width: 190, height: 54 };
const windowSize = { width: 390, height: 844 };
const insets = { left: 0, right: 0, top: 47, bottom: 34 };
const leftCell = { x: 5, y: 5, width: 95, height: 44 };
const rightCell = { x: 100, y: 5, width: 85, height: 44 };

test('centers above the touch, flips below the notch, and clamps at the sides', () => {
  expect(positionCapsule({ x: 195, y: 400 }, menu, windowSize, insets)).toEqual({ x: 100, y: 330 });
  expect(positionCapsule({ x: 2, y: 70 }, menu, windowSize, insets)).toEqual({ x: 16, y: 86 });
  expect(positionCapsule({ x: 388, y: 793 }, menu, windowSize, insets)).toEqual({ x: 184, y: 723 });
});

test('hover has a margin, release needs an exact enabled cell', () => {
  expect(hitCapsule({ x: 170, y: -5 }, menu, [leftCell, rightCell], true)).toBe(1);
  expect(hitCapsule({ x: 170, y: -5 }, menu, [leftCell, rightCell], false)).toBe(-1);
  expect(hitCapsule({ x: 170, y: 20 }, menu, [leftCell, undefined], false)).toBe(-1);
  expect(hitCapsule({ x: 170, y: 20 }, menu, [leftCell, undefined], true)).toBe(0);
  expect(hitCapsule({ x: 150, y: 80 }, menu, [leftCell, rightCell], true)).toBe(-1);
});

function openMenu() {
  const ref = createRef<GlassActionsHandle>();
  const onAction = jest.fn();
  const screen = render(<GlassActions ref={ref} dark={false} onAction={onAction}
    items={[{ id: 'rename', title: '重命名' }, { id: 'trash', title: '删除', destructive: true }]} />);
  act(() => ref.current!.open(140, 200));
  const shell = screen.UNSAFE_getAllByType(Animated.View).find(node => node.props.onLayout)!;
  fireEvent(shell, 'layout', { nativeEvent: { layout: { x: 0, y: 0, ...menu } } });
  fireEvent(screen.getByLabelText('重命名'), 'layout', { nativeEvent: { layout: leftCell } });
  fireEvent(screen.getByLabelText('删除'), 'layout', { nativeEvent: { layout: rightCell } });
  const touch = shell.findAllByType(View).find(node => node.props.onResponderMove && node.props.onResponderGrant)!;
  return { ref, onAction, screen, touch };
}

beforeEach(() => jest.clearAllMocks());

test('holding still keeps the menu open; moving across actions ticks once and executes on lift', () => {
  const { ref, onAction, screen } = openMenu();
  act(() => ref.current!.track!('end', 140, 200));
  expect(screen.getByLabelText('重命名')).toBeTruthy();
  expect(onAction).not.toHaveBeenCalled();
  act(() => {
    ref.current!.track!('move', 180, 150);
    ref.current!.track!('move', 100, 150);
    ref.current!.track!('move', 99, 150);
    ref.current!.track!('end', 99, 150);
  });
  expect(impactAsync).toHaveBeenCalledWith('medium');
  expect(selectionAsync).toHaveBeenCalledTimes(1);
  expect(onAction.mock.calls).toEqual([['rename']]);
});

test('a fresh touch can slide out to cancel and slide between actions to select', () => {
  const { touch, onAction } = openMenu();
  const send = (event: string, pageX: number, pageY: number) =>
    fireEvent(touch, event, { nativeEvent: { pageX, pageY } });
  send('responderGrant', 180, 150);
  send('responderMove', 180, 195);
  send('responderRelease', 180, 195);
  expect(onAction).not.toHaveBeenCalled();
  send('responderGrant', 180, 150);
  send('responderMove', 100, 150);
  send('responderRelease', 100, 150);
  expect(onAction.mock.calls).toEqual([['rename']]);
});
