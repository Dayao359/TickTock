import { tr } from '../language';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
export type CardAction = { label: string; run: () => void; danger?: boolean; disabled?: boolean };

// Coordinates and stroke match the native long-press menu in GlassIcons.kt.
const menuPaths = {
  trash: 'M4 6.5H20 M9 6.5V4H15V6.5 M6 6.5L7 20H17L18 6.5 M10 10L10.3 16.5 M14 10L13.7 16.5',
  undo: 'M8 4L3 9L8 14 M4 9H14C22 9 22 19 15 19',
  clock: 'M12 3.5a8.5 8.5 0 1 1 0 17a8.5 8.5 0 1 1 0-17 M12 7V12L15.5 14',
  pencil: 'M4 20L5 15.5L16 4.5L19.5 8L8.5 19Z M14 6.5L17.5 10',
  list: 'M8.5 6H21 M8.5 12H21 M8.5 18H21 M3.9 6h.01 M3.9 12h.01 M3.9 18h.01',
};

function ActionIcon({ action }: { action: CardAction }) {
  const name = action.danger ? 'trash'
    : action.label === '恢复' || action.label === '撤销打卡' ? 'undo'
    : action.label === '批量删除' || action.label === '详情' ? 'list'
    : action.label === '进入专注' ? 'clock' : 'pencil';
  return <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="2.05" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={menuPaths[name]} />
  </svg>;
}

export function TaskActions({ children, actions }: { children: ReactNode; actions: CardAction[] }) {
  const [point, setPoint] = useState<{ x: number; y: number } | null>(null);
  const [pressed, setPressed] = useState(false);
  const timer = useRef<number>(0),
    last = useRef({ x: 0, y: 0 }),
    fired = useRef(false);
  const menu = useRef<HTMLDivElement>(null);
  const anchor = useRef<HTMLDivElement>(null);
  const heldPointer = useRef<number | null>(null);
  const [highlight, setHighlight] = useState<string | null>(null);
  function cancel() {
    clearTimeout(timer.current);
    setPressed(false);
  }
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (!point) return;
    menu.current?.querySelector('button:enabled')?.focus({ preventScroll: true });
    // The strip can scroll until the hold opens the menu. Then the same finger tracks the actions.
    const card = anchor.current;
    const holdMenu = (event: TouchEvent) => { if (event.cancelable) event.preventDefault(); };
    card?.addEventListener('touchmove', holdMenu, {passive: false});
    return () => card?.removeEventListener('touchmove', holdMenu);
  }, [point]);
  function open(x: number, y: number) {
    cancel();
    navigator.vibrate?.(8);
    fired.current = true;
    setHighlight(null);
    setPoint({ x, y });
  }
  const width = Math.min(actions.length * 88 + 12, window.innerWidth - 24);
  const height = 54;
  return (
    <div
      ref={anchor}
      className="press-card"
      data-pressed={pressed}
      data-menu-open={point !== null}
      onContextMenu={(e) => {
        e.preventDefault();
        open(e.clientX, e.clientY);
      }}
      onKeyDown={(e) => {
        if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
          e.preventDefault();
          const r = e.currentTarget.getBoundingClientRect();
          open(r.right - 12, r.top + 24);
        }
      }}
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0) return;
        clearTimeout(timer.current);
        heldPointer.current = e.pointerId;
        fired.current = false;
        last.current = { x: e.clientX, y: e.clientY };
        setPressed(true);
        const card = e.currentTarget;
        const pointer = e.pointerId;
        timer.current = window.setTimeout(() => {
          if (card.isConnected && heldPointer.current === pointer) {
            card.setPointerCapture(pointer);
            open(last.current.x, last.current.y);
          }
        }, 450);
      }}
      onPointerMove={(e) => {
        if (point && heldPointer.current === e.pointerId) {
          const item = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[role=menuitem]');
          setHighlight(item?.dataset.action ?? null);
          return;
        }
        if (Math.hypot(e.clientX - last.current.x, e.clientY - last.current.y) > 10) cancel();
      }}
      onPointerUp={(e) => {
        cancel();
        if (point && heldPointer.current === e.pointerId) {
          const item = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[role=menuitem]');
          const action = actions.find(a => item && menu.current?.contains(item) && a.label === item.dataset.action);
          if (action && !action.disabled) {
            setPoint(null);
            action.run();
          }
        }
        heldPointer.current = null;
      }}
      onPointerCancel={() => { heldPointer.current = null; cancel(); setPoint(null); }}
      onPointerLeave={cancel}
      onClickCapture={(e) => {
        // Touch browsers may retarget the hold's generated click to the new backdrop.
        if (fired.current && e.detail !== 0) {
          e.stopPropagation();
          e.preventDefault();
          fired.current = false;
        }
      }}
    >
      {children}
      {point &&
        createPortal(
          <div
            ref={menu}
            className="menu-backdrop"
            onPointerDown={(e) => {
              e.stopPropagation();
              fired.current = false;
            }}
            onClick={(e) => {
              e.stopPropagation();
              setPoint(null);
              fired.current = false;
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                fired.current = false;
                setPoint(null);
              }
            }}
          >
            <div
              role="menu"
              aria-label={tr('卡片操作')}
              className="glass-menu"
              style={{
                width,
                left: Math.max(12, Math.min(window.innerWidth - width - 12, point.x - width / 2)),
                top: Math.max(
                  12,
                  Math.min(
                    window.innerHeight - height - 12,
                    point.y >= height + 22 ? point.y - height - 10 : point.y + 10,
                  ),
                ),
                transformOrigin: point.y >= height + 22 ? 'center bottom' : 'center top',
              }}
            >
              {actions.map((a) => {
                return (
                  <button
                    role="menuitem"
                    disabled={a.disabled}
                    data-action={a.label}
                    data-highlighted={highlight === a.label}
                    key={a.label}
                    type="button"
                    className={a.danger ? 'text-red-600' : ''}
                    onClick={() => a.run()}
                  >
                    <ActionIcon action={a} />
                    {tr(a.label)}
                  </button>
                );
              })}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
