/** Shared by quick-create dialogs and the task header's floating input. */
export function floatingMotion(progress: number, reduced: boolean, dx: number, dy: number) {
  'worklet';
  return {
    opacity: progress,
    transform: [
      { translateX: reduced ? 0 : dx * (1 - progress) },
      { translateY: reduced ? 0 : dy * (1 - progress) },
      { scale: reduced ? 1 : 0.14 + 0.86 * progress },
    ],
  };
}
