import { tr } from '../language';
import { DrawerIcon } from './DrawerIcon';
import { createContext, useContext, type ReactNode } from 'react';
import type { CustomerTask as Task } from '@ticktock/shared-types/customer';
import { TAB_CONFIG, type MobileTab } from '../mobileConfig';

const PRIORITY_CONFIG: Record<string, { bg: string; text: string; label: string }> = {
  high: { bg: 'bg-red-50', text: 'text-red-600', label: '高' },
  medium: { bg: 'bg-yellow-50', text: 'text-yellow-600', label: '中' },
  low: { bg: 'bg-blue-50', text: 'text-blue-600', label: '低' },
};

export const SettingsAction = createContext<() => void>(() => {});

export function MobilePageHeader({
  tab,
  subtitle,
  next, progress = 0, direction = 1,
  rightAction,
}: {
  tab: MobileTab;
  subtitle?: string;
  next?: MobileTab;
  progress?: number;
  direction?: number;
  rightAction?: ReactNode;
}) {
  const settings = useContext(SettingsAction);
  const config = TAB_CONFIG[tab];
  return (
    <header className="mobile-header">
      <button type="button" aria-label={tr('打开侧边栏')} onClick={settings}>
        <DrawerIcon name="menu" size={24} />
      </button>
      <div className="min-w-0 text-center">
        <div className="mobile-titles">
          <h1 style={{ color: config.hex, opacity: 1 - progress, transform: 'translateX(' + (-25 * direction * progress) + 'px)' }}>{config.title}</h1>
          {next && <h1 aria-hidden style={{ color: TAB_CONFIG[next].hex, opacity: progress, transform: 'translateX(' + (25 * direction * (1 - progress)) + 'px)' }}>{TAB_CONFIG[next].title}</h1>}
        </div>
        {subtitle && <p className="truncate text-xs text-gray-500">{subtitle}</p>}
      </div>
      <div className="justify-self-end">{rightAction}</div>
    </header>
  );
}

export function MobileTaskCard({
  task, selected, inList, onPress, onToggleComplete, onDelete,
}: {
  task: Task;
  selected?: boolean;
  inList?: boolean;
  onPress: (id: string, source?: HTMLElement) => void;
  onToggleComplete: (id: string) => void;
  onDelete?: (id: string) => void;
}) {
  const checked = selected ?? task.completed;
  const dateDisplay = task.date?.slice(5);
  const overdue = !!task.date && !task.completed && task.date < new Date().toLocaleDateString('sv-SE');
  const priority = task.priority && PRIORITY_CONFIG[task.priority];

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={task.title}
      onKeyDown={(event) => {
        if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault();
          onPress(task.id, event.currentTarget);
        }
      }}
      onClick={event => onPress(task.id, event.currentTarget)}
      className="mobile-task-card"
      data-selected={selected}
      data-done={task.completed}
    >
      <button
        type="button" role="checkbox" aria-checked={checked}
        aria-label={tr(selected !== undefined ? '选择' : '完成状态') + ' ' + task.title}
        onClick={event => { event.stopPropagation(); onToggleComplete(task.id); }}
      >
        <span className="flex" style={{ color: checked ? selected !== undefined ? '#3b82f6' : '#22c55e' : '#9ca3af' }}>
          <DrawerIcon name={checked ? 'checkbox' : 'square-outline'} size={22} />
        </span>
      </button>
      <div className="task-summary" data-dated={inList || !!dateDisplay}>
        <span className="truncate">{task.title}</span>
        <div className="flex items-center gap-2">
          {dateDisplay && <span className={`inline-flex items-center gap-1 text-[11px] ${overdue ? 'text-red-500' : 'text-gray-500'}`}>
            <DrawerIcon name="calendar-outline" size={12} />{dateDisplay}
          </span>}
          {priority && <span className={`whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] ${priority.bg} ${priority.text}`}>{tr(priority.label)}</span>}
          {(inList || dateDisplay) && task.repeat && task.repeat !== 'none' && <span role="img" aria-label={tr('重复频率')} className="text-slate-500"><DrawerIcon name="repeat-outline" size={15} /></span>}
          {(inList || dateDisplay) && task.reminder && <span role="img" aria-label={tr('任务提醒')} className="text-slate-500"><DrawerIcon name="notifications-outline" size={14} /></span>}
        </div>
      </div>
      {task.deleted && onDelete && selected === undefined && (
        <button type="button" aria-label={tr('永久删除 {0}', task.title)} className="p-2 text-red-500" onClick={event => {
          event.stopPropagation();
          onDelete(task.id);
        }}><DrawerIcon name="trash-outline" size={18} /></button>
      )}
    </div>
  );
}
