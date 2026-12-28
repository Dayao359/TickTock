import { clamp, Easing } from 'react-native-reanimated';

export const tabSwipeThreshold = 14;

export function pageOffsets(count: number, selected: number, drag = 0) {
  'worklet';
  return Array.from({ length: count }, (_, i) => i - selected + drag);
}

// Even a distant destination enters from the adjacent edge, without flashing intermediate pages.
export function pageTransition(offsets: number[], next: number) {
  'worklet';
  const start = [...offsets];
  start[next] = clamp(start[next], -1, 1);
  const end = start.map((left, i) => {
    if (i === next) return 0;
    if (Math.abs(left) >= 1) return left;
    return left < start[next] ? -1 : 1;
  });
  return { start, end };
}

export function pageTiming(distance: number) {
  'worklet';
  return { duration: 120 + 140 * Math.abs(distance), easing: Easing.bezier(0.2, 0.65, 0.25, 1) };
}

export function pageStep(drag: number, velocity: number) {
  'worklet';
  const projected = drag + clamp(velocity * 0.15, -0.45, 0.45);
  return Math.abs(projected) >= 0.32 && Math.sign(projected) === Math.sign(drag) ? -Math.sign(drag) : 0;
}

export function drawerTiming() {
  'worklet';
  return { duration: 300, easing: Easing.out(Easing.cubic) };
}
