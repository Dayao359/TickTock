import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { DrawerIcon } from './DrawerIcon';

export type SettingsOption = { key: string; label: string; icon: string; checked?: boolean; select: () => void };

export function SettingsModal({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog ref={ref} className="prefs-confirm" aria-label={title}
    onClick={e => {
      if (e.target !== e.currentTarget) return;
      const r = e.currentTarget.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close();
    }}
    onCancel={e => { e.preventDefault(); e.stopPropagation(); close(); }}>{children}</dialog>;
}

export function SettingsDropdown({ title, value, expanded, toggle, close, disabled, options, width = 176 }: {
  title: string; value: string; expanded: boolean; toggle: () => void; close: () => void;
  disabled: boolean; options: SettingsOption[]; width?: number;
}) {
  const anchor = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDialogElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();
  const [position, setPosition] = useState({ left: 0, top: 0, width, height: 0 });
  useLayoutEffect(() => {
    if (!expanded) return;
    const dialog = popup.current!;
    dialog.showModal();
    const measure = () => {
      const bounds = anchor.current!.getBoundingClientRect();
      const box = dialog.getBoundingClientRect();
      const padding = getComputedStyle(dialog);
      const topInset = parseFloat(padding.paddingTop) || 0;
      const bottomInset = parseFloat(padding.paddingBottom) || 0;
      const above = bounds.top - box.top - topInset - 12;
      const below = box.bottom - bottomInset - bounds.bottom - 12;
      const w = Math.min(box.width - 32, width);
      const h = Math.min(options.length * 48 + 12, Math.max(48, Math.max(above, below) - 5));
      const y = below >= h + 5 || below >= above ? bounds.bottom - box.top + 5 : bounds.top - box.top - h - 5;
      setPosition({
        left: Math.max(12, Math.min(box.width - w - 12, bounds.right - box.left - w)),
        top: Math.max(topInset + 8, Math.min(y, box.height - bottomInset - h - 8)), width: w, height: h,
      });
    };
    measure();
    const items = menu.current!;
    (items.querySelector<HTMLElement>('[aria-checked="true"]') || items.querySelector('button'))?.focus({ preventScroll: true });
    const observer = new ResizeObserver(measure);
    observer.observe(anchor.current!);
    observer.observe(dialog);
    const page = anchor.current!.closest('.drawer-page');
    page?.addEventListener('animationend', measure);
    window.visualViewport?.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      page?.removeEventListener('animationend', measure);
      window.visualViewport?.removeEventListener('resize', measure);
      dialog.close();
    };
  }, [expanded, width, options.length]);
  return <>
    <button ref={anchor} className="prefs-row" aria-haspopup="menu" aria-controls={expanded ? id : undefined}
      aria-expanded={expanded} disabled={disabled} onClick={toggle}>
      <span>{title}</span><span className="prefs-value">{value}</span><DrawerIcon name={expanded ? 'chevron-up' : 'chevron-down'} size={17} />
    </button>
    {expanded && <dialog className="prefs-popover" aria-label={title} ref={popup}
      onClick={e => { if (e.target === e.currentTarget) close(); }}
      onCancel={e => { e.preventDefault(); e.stopPropagation(); close(); }}>
      <div ref={menu} role="menu" aria-label={title} id={id} className="prefs-options" style={position}
        onKeyDown={e => {
          if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return;
          e.preventDefault();
          const items = Array.from(menu.current!.querySelectorAll('button')) as HTMLButtonElement[];
          const i = items.indexOf(document.activeElement as HTMLButtonElement);
          const next = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : (i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
          items[next]?.focus();
        }}>
        {options.map(o => <button type="button" key={o.key} role={o.checked === undefined ? 'menuitem' : 'menuitemradio'}
          aria-checked={o.checked} onClick={() => { close(); o.select(); }}>
          <DrawerIcon name={o.icon} /><span>{o.label}</span>{o.checked && <DrawerIcon name="checkmark" size={21} />}
        </button>)}
      </div>
    </dialog>}
  </>;
}
