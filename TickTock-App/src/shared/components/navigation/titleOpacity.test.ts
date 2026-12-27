import { titleOpacity } from './titleOpacity';

const visible = (offsets: number[]) =>
  offsets.map((_, i) => titleOpacity(offsets, i)).filter((opacity) => opacity > 0);

test('only one title is visible while scrubbing across all five tabs', () => {
  for (let tick = 0; tick <= 400; tick++) {
    const offsets = Array.from({ length: 5 }, (_, i) => i - tick / 100);
    expect(visible(offsets).length).toBeLessThanOrEqual(1);
    if (tick % 100 === 0) expect(visible(offsets)).toEqual([1]);
  }
});

test('outgoing titles clear before the incoming title, including interrupted jumps', () => {
  expect(visible([-0.5, 1, 2, 3, 0.5])).toEqual([]);
  expect(visible([-0.25, 1, 2, 3, 0.75])).toEqual([0.5]);
  const interrupted = [-0.35, 1, 0.4, -1, 0.1];
  expect(visible(interrupted)).toEqual([0.8]);
  expect(titleOpacity(interrupted, 4)).toBe(0.8);
});
