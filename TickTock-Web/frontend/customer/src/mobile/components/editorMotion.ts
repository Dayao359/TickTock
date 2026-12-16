// Android EditorExpansion and expandFrom use the same in/out sine curve.
export const expandTiming = { duration: 370, easing: 'cubic-bezier(.37,0,.63,1)' };
export const collapseDuration = 330;

export function expandEditor(frame: HTMLElement, content: HTMLElement, source: DOMRect) {
  const bounds = frame.getBoundingClientRect();
  const dx = source.left - bounds.left, dy = source.top - bounds.top;
  const right = Math.max(0, bounds.width - source.width);
  const bottom = Math.max(0, bounds.height - source.height);
  return [
    frame.animate([
      { transform: 'translate(' + dx + 'px,' + dy + 'px)', clipPath: 'inset(0px ' + right + 'px ' + bottom + 'px 0px round 24px)' },
      { transform: 'translate(0px,0px)', clipPath: 'inset(0px round 0px)' },
    ], expandTiming),
    frame.animate([{ opacity: 0 }, { opacity: 1, offset: .12 }, { opacity: 1 }], expandTiming),
    content.animate([{ opacity: 0 }, { opacity: 0, offset: .15 }, { opacity: 1, offset: .65 }, { opacity: 1 }], expandTiming),
  ];
}

// Reversing an unfinished entrance also handles Back during the animation.
export function reverseMotion(animations: Animation[], duration: number, done: () => void) {
  if (!animations.length) { done(); return; }
  animations[0].onfinish = done;
  for (const animation of animations) {
    const effect = animation.effect!;
    const opening = Number(effect.getTiming().duration);
    // A reversed ease-out cubic gives the quick sheet its accelerating exit.
    effect.updateTiming({ fill: 'both', ...(opening === 250 ? { easing: 'cubic-bezier(.333,1,.667,1)' } : {}) });
    animation.updatePlaybackRate(-opening / duration);
    animation.play();
  }
}
