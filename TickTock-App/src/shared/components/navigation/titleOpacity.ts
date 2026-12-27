// Offsets come from the pager, including interrupted jumps and tab-bar scrubbing.
// Fade to zero at the midpoint. A tie must never draw two titles over each other.
export function titleOpacity(offsets: readonly number[], index: number) {
  'worklet';
  const distance = Math.abs(offsets[index] ?? 1);
  if (distance >= 0.5) return 0;
  for (let i = 0; i < offsets.length; i++) {
    if (i !== index && Math.abs(offsets[i]) <= distance) return 0;
  }
  return 1 - 2 * distance;
}
