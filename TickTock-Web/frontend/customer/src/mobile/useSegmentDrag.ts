import { useRef, type PointerEvent, type RefObject } from 'react';

export function useSegmentDrag(cancelTapRef: RefObject<boolean>) {
  const finger = useRef<{
    bar: HTMLElement; x: number; y: number; pointer: number; width: number;
    start: number; active: number; last: number; slot?: number;
  } | null>(null);
  function reset() {
    const bar = finger.current?.bar;
    bar?.style.removeProperty('--finger');
    bar?.style.removeProperty('--travel');
    bar?.removeAttribute('data-drag');
    finger.current = null;
  }
  return {
    onPointerDownCapture(event: PointerEvent<HTMLElement>) {
      if (!event.isPrimary) { reset(); return; }
      if (event.button) return;
      cancelTapRef.current = false;
      const bar = (event.target as HTMLElement).closest<HTMLElement>('.task-filter-bar, .mobile-segments:not(.stats-range)');
      if (!bar) return;
      const items = Array.from(bar.querySelectorAll('button'));
      const first = items[0].getBoundingClientRect();
      const last = items.length - 1;
      const start = Math.max(0, Math.min(last, Math.floor((event.clientX - first.left) / first.width)));
      finger.current = { bar, pointer: event.pointerId, x: event.clientX, y: event.clientY,
        width: first.width, start, last, active: items.findIndex(item => item.ariaPressed === 'true') };
    },
    onPointerMoveCapture(event: PointerEvent<HTMLElement>) {
      const held = finger.current;
      if (!held || held.pointer !== event.pointerId) return;
      const dx = event.clientX - held.x;
      if (held.slot === undefined) {
        if (Math.abs(event.clientY - held.y) > 12) {
          cancelTapRef.current = true;
          reset();
          return;
        }
        if (Math.abs(dx) <= 6) return;
        held.bar.setPointerCapture(held.pointer);
      }
      // Android's FilterPill measures travel from the initially touched segment.
      const pos = Math.max(0, Math.min(held.last, held.start + dx / held.width));
      held.slot = Math.round(pos);
      held.bar.dataset.drag = 'true';
      held.bar.style.setProperty('--finger', String(pos));
      held.bar.style.setProperty('--travel', String(Math.min(1, Math.abs(pos - held.active))));
    },
    onPointerUpCapture(event: PointerEvent<HTMLElement>) {
      const held = finger.current;
      if (!held || held.pointer !== event.pointerId) return;
      reset();
      if (held.slot === undefined) return;
      if (held.slot !== held.active) held.bar.querySelectorAll('button')[held.slot]?.click();
      cancelTapRef.current = true;
    },
    onPointerCancelCapture: reset,
  };
}
