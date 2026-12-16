import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { tr } from '../language';
import './time-picker.css';

const pad = (n: number) => String(n).padStart(2, '0');
const optionHeight = 48;

function TimeColumn({ label, count, value, select }: {
  label: string;
  count: number;
  value: number;
  select: (next: number) => void;
}) {
  return (
    <div className="clock-column">
      <strong>{label}</strong>
      <div role="radiogroup" aria-label={label}
        onKeyDown={event => {
          if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
          event.preventDefault();
          const step = event.key === 'ArrowUp' ? -1 : 1;
          const index = event.key === 'Home' ? 0 : event.key === 'End' ? count - 1 : (value + step + count) % count;
          select(index);
          (event.currentTarget.children[index] as HTMLElement).focus();
        }}>
        {Array.from({ length: count }, (_, n) => (
          <button key={n} type="button" role="radio" tabIndex={n === value ? 0 : -1}
            aria-label={label + ' ' + pad(n)} aria-checked={value === n} onClick={() => select(n)}>
            {pad(n)}
          </button>
        ))}
      </div>
    </div>
  );
}

type PickerProps = {
  anchor: DOMRect;
  value: string;
  duration?: boolean;
  onConfirm: (time: string) => void;
  onClose: () => void;
  secondaryLabel?: string;
  onSecondary?: () => void;
};

export function TimePickerPanel({
  anchor, value, duration = false, onConfirm, onClose, secondaryLabel, onSecondary,
}: PickerProps) {
  const popup = useRef<HTMLDialogElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [first, setFirst] = useState(() => value ? Number(value.split(':')[0]) : new Date().getHours());
  const [second, setSecond] = useState(() => value ? Number(value.split(':')[1]) : new Date().getMinutes());
  const firstLabel = tr(duration ? '分钟' : '小时');
  const secondLabel = tr(duration ? '秒数' : '分钟');
  useLayoutEffect(() => {
    const dialog = popup.current!;
    const menu = panel.current!;
    dialog.showModal();
    const position = () => {
      const box = dialog.getBoundingClientRect();
      const insets = getComputedStyle(dialog);
      const topInset = parseFloat(insets.paddingTop);
      const bottomInset = parseFloat(insets.paddingBottom);
      const above = anchor.top - box.top - topInset - 12;
      const below = box.bottom - anchor.bottom - bottomInset - 12;
      const width = Math.min(box.width - 32, 228);
      const height = Math.min(6 * optionHeight + 12, Math.max(3 * optionHeight, Math.max(above, below) - 5));
      const right = duration ? anchor.left + anchor.width / 2 + width / 2 : anchor.right;
      const top = (below >= height + 5 || below >= above ? anchor.bottom + 5 : anchor.top - height - 5) - box.top;
      menu.style.left = Math.max(12, Math.min(right - box.left - width, box.width - width - 12)) + 'px';
      menu.style.top = Math.max(topInset + 8, Math.min(top, box.height - bottomInset - height - 8)) + 'px';
      menu.style.width = width + 'px';
      menu.style.height = height + 'px';
    };
    position();
    for (const column of menu.querySelectorAll<HTMLElement>('[role=radiogroup]')) {
      const selected = column.querySelector<HTMLElement>('[aria-checked=true]')!;
      column.scrollTop = Math.max(0, selected.offsetTop - optionHeight);
    }
    const observer = new ResizeObserver(position);
    observer.observe(dialog);
    return () => {
      observer.disconnect();
      dialog.close();
    };
  }, [anchor, duration]);
  return createPortal(
    <dialog className="clock-popup" ref={popup} aria-label={firstLabel + ' ' + secondLabel}
      onClick={e => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
      onCancel={e => { e.preventDefault(); e.stopPropagation(); onClose(); }}>
      <div className="clock-panel" ref={panel}>
        <TimeColumn label={firstLabel} count={duration ? 301 : 24} value={first}
          select={n => { setFirst(n); if (n === 300) setSecond(0); }} />
        <TimeColumn label={secondLabel} count={first === 300 ? 1 : 60} value={second} select={setSecond} />
        <footer>
          {secondaryLabel && <button type="button" onClick={() => { onSecondary?.(); onClose(); }}>{secondaryLabel}</button>}
          <button type="button" disabled={duration && !first && !second} onClick={() => {
            onConfirm(pad(first) + ':' + pad(second));
            onClose();
          }}>{tr('确定')}</button>
        </footer>
      </div>
    </dialog>, document.body,
  );
}
