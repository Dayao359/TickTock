import { tr } from '../language';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { TAB_CONFIG, type MobileTab } from '../mobileConfig';

// Icon paths from the Android 1.0.7 bottom tab bar.
const items = [
  {
    key: 'tasks',
    label: '任务',
    icon: {
      stroke:
        'M5 3.5h14a1.5 1.5 0 011.5 1.5v14a1.5 1.5 0 01-1.5 1.5H5A1.5 1.5 0 013.5 19V5A1.5 1.5 0 015 3.5zM7.5 12l3.2 3.2 6.3-7',
      solid: 'M5 3h14a2 2 0 012 2v14a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2z',
      cutout: 'M7.5 12l3.2 3.2 6.3-7',
    },
  },
  {
    key: 'matrix',
    label: '矩阵',
    icon: {
      stroke: 'M3.5 3.5h7v7h-7zM13.5 3.5h7v7h-7zM3.5 13.5h7v7h-7zM13.5 13.5h7v7h-7z',
      solid: 'M3 3h8v8H3zM13 3h8v8h-8zM3 13h8v8H3zM13 13h8v8h-8z',
    },
  },
  {
    key: 'focus',
    label: '专注',
    icon: {
      stroke: 'M9 2h6M12 2v2.5M17.8 6.2l1.7-1.7M12 5a8 8 0 100 16 8 8 0 000-16zM12 13l3.3-3.5',
      solid: 'M9 1.5h6v2H13v1a8.6 8.6 0 014.8 2l1.5-1.5 1.3 1.3-1.5 1.5A8.5 8.5 0 1111 4.5v-1H9z',
      cutout: 'M12 13l3.3-3.5',
    },
  },
  {
    key: 'countdown',
    label: '沙漏',
    icon: {
      stroke:
        'M5 3h14M5 21h14M6.5 3.5c0 4.6 1.6 6.1 5.5 8.5-3.9 2.4-5.5 3.9-5.5 8.5M17.5 3.5c0 4.6-1.6 6.1-5.5 8.5 3.9 2.4 5.5 3.9 5.5 8.5',
      solid:
        'M4.5 2.5h15v2h-1c-.2 3.1-1.6 5.5-4.8 7.5 3.2 2 4.6 4.4 4.8 7.5h1v2h-15v-2h1c.2-3.1 1.6-5.5 4.8-7.5-3.2-2-4.6-4.4-4.8-7.5h-1z',
      cutout: 'M8.5 6h7',
    },
  },
  {
    key: 'stats',
    label: '统计',
    icon: {
      stroke: 'M3 13h4v8H3zM10 3h4v18h-4zM17 8h4v13h-4z',
      solid: 'M3 13h4v8H3zM10 3h4v18h-4zM17 8h4v13h-4z',
    },
  },
] as const;
export const tabOrder: MobileTab[] = items.map((item) => item.key);
function TabIcon({ index, selected }: { index: number; selected: boolean }) {
  const icon = items[index].icon;
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" strokeLinejoin="round" strokeLinecap="round">
      {selected ? (
        <>
          <path d={icon.solid} fill="currentColor" />
          {'cutout' in icon && <path d={icon.cutout} stroke="var(--color-surface)" fill="none" strokeWidth="1.8" />}
        </>
      ) : (
        <path d={icon.stroke} fill="none" stroke="currentColor" strokeWidth="1.65" />
      )}
    </svg>
  );
}

export function GlassTabs({ activeTab, swipePosition, onTabPress }: { activeTab: MobileTab; swipePosition?: number; onTabPress: (tab: MobileTab) => void }) {
  const [finger, setFinger] = useState<number | null>(null);
  const [pressedSlot, setPressedSlot] = useState<number | null>(null);
  const start = useRef<{ id: number; x: number; index: number; width: number; time: number; moved: boolean } | null>(null);
  const [lifted, setLifted] = useState(false);
  const landing = useRef<number | undefined>(undefined);
  useEffect(() => () => clearTimeout(landing.current), []);
  const suppressClick = useRef(false);
  const index = tabOrder.indexOf(activeTab),
    position = finger ?? pressedSlot ?? swipePosition ?? index;
  return (
    <nav
      aria-label={tr('主导航')}
      className="glass-nav"
      data-dragging={finger !== null || swipePosition !== undefined}
      data-held={lifted}
      style={{ '--slot': position, '--tint': TAB_CONFIG[tabOrder[Math.round(position)]].hex } as CSSProperties}
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0) return;
        suppressClick.current = false;
        clearTimeout(landing.current);
        const track = e.currentTarget.querySelector('.glass-track')!.getBoundingClientRect();
        const width = track.width / items.length;
        const index = Math.max(0, Math.min(items.length - 1, Math.floor((e.clientX - track.left) / width)));
        start.current = { id: e.pointerId, x: e.clientX, index, width, time: e.timeStamp, moved: false };
        (e.target as Element).setPointerCapture(e.pointerId);
        setPressedSlot(index);
        setLifted(true);
      }}
      onPointerMove={(e) => {
        const hold = start.current;
        if (!hold || hold.id !== e.pointerId) return;
        const dx = e.clientX - hold.x;
        if (!hold.moved && Math.abs(dx) < 6) return;
        hold.moved = true;
        setFinger(Math.max(0, Math.min(items.length - 1, hold.index + dx / hold.width)));
      }}
      onPointerUp={(e) => {
        const hold = start.current;
        if (!hold || hold.id !== e.pointerId) return;
        const dx = e.clientX - hold.x;
        const offset = hold.moved || Math.abs(dx) >= 6 ? dx / hold.width : 0;
        const target = Math.max(0, Math.min(items.length - 1, Math.round(hold.index + offset)));
        suppressClick.current = true;
        onTabPress(tabOrder[target]);
        start.current = null;
        setFinger(null);
        setPressedSlot(null);
        landing.current = window.setTimeout(() => setLifted(false), Math.max(0, 160 - (e.timeStamp - hold.time)));
      }}
      onPointerCancel={() => {
        start.current = null;
        setFinger(null);
        setPressedSlot(null);
        setLifted(false);
      }}
    >
      <div className="glass-track">
        <div className="glass-lens" />
      </div>
      {tabOrder.map((key, i) => {
        const { label, hex } = TAB_CONFIG[key];
        const selected = Math.round(position) === i;
        return (
          <button
            key={key}
            type="button"
            aria-current={key === activeTab ? 'page' : undefined}
            aria-label={tr(label)}
            style={{ color: selected ? hex : undefined }}
            onClick={event => {
              if (!event.detail || !suppressClick.current) onTabPress(key);
              suppressClick.current = false;
            }}
          >
            <TabIcon index={i} selected={selected} />
            <span>{tr(label)}</span>
          </button>
        );
      })}
      <div className="glass-magnifier-track" aria-hidden="true">
        <div className="glass-magnifier" style={{ left: ((position + 0.5) / items.length) * 100 + '%' }}>
          {items.map((item, i) => (
            <div
              key={item.key}
              className="glass-sample"
              style={{
                left: 50 + (i - position) * 87 + '%',
                color: Math.round(position) === i ? TAB_CONFIG[item.key].hex : undefined,
              }}
            >
              <TabIcon index={i} selected={Math.round(position) === i} />
              <span>{tr(item.label)}</span>
            </div>
          ))}
        </div>
      </div>
    </nav>
  );
}
