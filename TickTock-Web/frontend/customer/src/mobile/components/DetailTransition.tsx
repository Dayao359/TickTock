import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { collapseDuration, expandTiming } from './editorMotion';

// Keep the outgoing route mounted until the reverse transition finishes, including browser Back.
export function DetailTransition<T>({ value, origin, children }: {
  value: T | undefined;
  origin?: HTMLElement;
  children: (value: T) => ReactNode;
}) {
  const [last, setLast] = useState(value);
  const layer = useRef<HTMLDivElement>(null);
  const open = value !== undefined;
  const present = open || last !== undefined;
  if (open && last !== value) setLast(value);
  useLayoutEffect(() => {
    if (!present) return;
    const el = layer.current;
    if (!el) return;
    const end = () => {
      if (!open) {
        setLast(undefined);
        origin?.focus({ preventScroll: true });
      }
    };
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { end(); return; }
    const bounds = origin?.getBoundingClientRect();
    const from = bounds?.width ? bounds : new DOMRect(0, innerHeight * .6, innerWidth, innerHeight * .4);
    const dx = from.left + from.width / 2 - innerWidth / 2;
    const dy = from.top + from.height / 2 - innerHeight / 2;
    const scale = Math.min(1, Math.max(.35, from.width / innerWidth));
    const y = Math.max(0, (innerHeight - from.height / scale) * .5);
    const x = Math.max(0, (innerWidth - from.width / scale) * .5);
    const frames = [
      { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + scale + ')', clipPath: 'inset(' + y + 'px ' + x + 'px round 24px)' },
      { transform: 'translate(0px,0px) scale(1)', clipPath: 'inset(0px 0px round 0px)' },
    ];
    const timing: KeyframeAnimationOptions = {
      ...expandTiming, duration: open ? expandTiming.duration : collapseDuration,
      // Hold the collapsed frame until the closing layer is removed.
      direction: open ? 'normal' : 'reverse', fill: open ? 'backwards' : 'both',
    };
    const content = el.firstElementChild!;
    const zoom = content.animate(frames, timing);
    const fade = content.animate([{ opacity: 0 }, { opacity: 1, offset: .46 }, { opacity: 1 }], timing);
    const source = origin?.animate([{ opacity: 1 }, { opacity: 0, offset: .52 }, { opacity: 0 }], timing);
    const blur = el.animate([{ backdropFilter: 'blur(0px)' }, { backdropFilter: 'blur(9px)', offset: .54 },
      { backdropFilter: 'blur(9px)' }], timing);
    zoom.onfinish = end;
    return () => {
      zoom.onfinish = null;
      zoom.cancel();
      fade.cancel();
      source?.cancel();
      blur.cancel();
    };
  }, [open, origin, present]);
  const content = value ?? last;
  if (content === undefined) return null;
  return <div className="mobile-detail-transition" inert={!open} ref={layer}>
    <div className="mobile-detail-content">{children(content)}</div>
  </div>;
}
