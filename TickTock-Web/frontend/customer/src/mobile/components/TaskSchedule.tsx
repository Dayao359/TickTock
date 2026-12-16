import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { DrawerIcon } from './DrawerIcon';
import type { CustomerTask, Priority, RepeatRule } from '@ticktock/shared-types/customer';
import { dayBit, nextDueDate, reminderAt, todayInZone } from '../../../../../backend/src/utils/taskSchedule';
import { tr, useMobileLanguage } from '../language';
import { SettingsDropdown } from './SettingsDropdown';
import { TimePickerPanel } from './TimePickerPanel';
import './taskEditor.css';
import './prompt.css';

export function TaskDialog({ title, className = '', children, onClose }: {
  title: string; className?: string; children: ReactNode; onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog ref={ref} className={'task-overlay ' + className} aria-label={title}
      onCancel={event => { event.preventDefault(); event.stopPropagation(); onClose(); }}
      onClick={event => {
        if (event.target !== event.currentTarget) return;
        const rect = event.currentTarget.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right ||
            event.clientY < rect.top || event.clientY > rect.bottom) onClose();
      }}>
      {children}
    </dialog>
  );
}

export function CalendarPicker({ value, onSelect, onClose }: {
  value: string; onSelect: (date: string) => void; onClose: () => void;
}) {
  const today = todayInZone();
  const locale = useMobileLanguage(s => s.language) === 'en' ? 'en-US' : 'zh-CN';
  const [month, setMonth] = useState(() => new Date((value || today).slice(0, 7) + '-01T12:00:00'));
  const day = (offset: number) => new Date(month.getFullYear(), month.getMonth(), offset + 1 - month.getDay(), 12);
  const move = (step: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + step, 1, 12));
  return (
    <TaskDialog title={tr('选择日期')} className="task-calendar" onClose={onClose}>
      <header>
        <button type="button" aria-label={tr('上个月')} onClick={() => move(-1)}><DrawerIcon name="chevron-back" size={20} /></button>
        <strong>{month.toLocaleDateString(locale, { year: 'numeric', month: 'long' })}</strong>
        <button type="button" aria-label={tr('下个月')} onClick={() => move(1)}><DrawerIcon name="chevron-forward" size={20} /></button>
      </header>
      <div className="task-days">
        {Array.from({ length: 7 }, (_, i) => (
          <small key={i}>{day(i).toLocaleDateString(locale, { weekday: 'narrow' })}</small>
        ))}
        {Array.from({ length: 42 }, (_, i) => {
          const date = day(i);
          const iso = date.toLocaleDateString('sv-SE');
          return <button type="button" key={iso} aria-label={iso} aria-pressed={iso === value}
            data-today={iso === today} data-muted={date.getMonth() !== month.getMonth()}
            onClick={() => { onSelect(iso); onClose(); }}><span>{date.getDate()}</span></button>;
        })}
      </div>
      <footer><button type="button" onClick={onClose}>{tr('取消')}</button></footer>
    </TaskDialog>
  );
}

const priorities = { high: '高', medium: '中', low: '低', none: '无' };
export function TaskPriority({ value, onChange, disabled = false }: {
  value: Priority; onChange: (priority: Priority) => void; disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return <SettingsDropdown title={tr('优先级')} value={tr(priorities[value])} disabled={disabled}
    expanded={open} toggle={() => setOpen(!open)} close={() => setOpen(false)}
    options={(Object.keys(priorities) as Priority[]).map(key => ({
      key, label: tr(priorities[key]), icon: 'flag-outline', checked: key === value, select: () => onChange(key),
    }))}/>;
}

export type Schedule = Pick<CustomerTask, 'repeat' | 'reminder' | 'repeatDays' | 'repeatAnchor' | 'scheduleZone'>;
const rules: Record<RepeatRule, string> = {
  none: '不重复', daily: '每天', weekday: '工作日', weekly: '每周', monthly: '每月', yearly: '每年',
};
const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const order = [1, 2, 3, 4, 5, 6, 0];

function localTime(instant: string, zone?: string | null) {
  if (!instant || !Number.isFinite(Date.parse(instant))) return null;
  const date = new Date(instant);
  const timeZone = zone ?? undefined;
  return {
    day: date.toLocaleDateString('sv-SE', { timeZone }),
    clock: date.toLocaleTimeString('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }),
  };
}

export function scheduleLabel(value: Schedule, date: string) {
  const days = value.repeatDays || dayBit(date || todayInZone(value.scheduleZone));
  const selected = order.filter(i => days & (1 << i)).map(i => tr(weekdays[i]));
  const rule = value.repeat === 'weekly'
    ? tr('每{0}', selected.join(useMobileLanguage.getState().language === 'en' ? ', ' : '、'))
    : tr(rules[value.repeat]);
  const local = localTime(value.reminder, value.scheduleZone);
  return local ? rule + ' · ' + local.clock : rule;
}

export function TaskSchedule({ value, date, title, onSave, onClose }: {
  value: Schedule; date: string; title: string; onSave: (next: Schedule) => void; onClose: () => void;
}) {
  const zone = value.scheduleZone || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const initial = localTime(value.reminder, zone);
  const [rule, setRule] = useState(value.repeat);
  const [enabled, setEnabled] = useState(!!initial);
  const [days, setDays] = useState(value.repeatDays || dayBit(date || todayInZone(zone)));
  const [alertDay, setAlertDay] = useState(initial?.day || date || todayInZone(zone));
  const [clock, setClock] = useState(initial?.clock || '09:00');
  const [preset, setPreset] = useState('');
  const [menu, setMenu] = useState<'rule' | 'date' | 'preset' | null>(null);
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const closeMenu = () => setMenu(null);
  function applyPreset(choice: string) {
    setPreset(choice);
    setError('');
    if (choice === '明天 9 点') {
      setAlertDay(nextDueDate(todayInZone(zone), 'daily'));
      setClock('09:00');
    } else {
      const later = localTime(new Date(Date.now() + 600000).toISOString(), zone)!;
      setAlertDay(later.day);
      setClock(later.clock);
    }
  }
  async function save() {
    if (busy || (rule === 'weekly' && !days)) return;
    const reminder = !enabled ? '' : initial?.day === alertDay && clock === initial.clock
      ? value.reminder : reminderAt(alertDay + 'T' + clock + ':00', zone);
    if (enabled && (!reminder || (reminder !== value.reminder && Date.parse(reminder) <= Date.now()))) {
      setError(tr('请选择未来的提醒时间，或调整截止日期'));
      return;
    }
    if (enabled && 'Notification' in window && Notification.permission === 'default') {
      setBusy(true);
      try { await Notification.requestPermission(); }
      catch { /* In-app reminder checks still run when system notifications are unavailable. */ }
      finally { setBusy(false); }
    }
    onSave({ repeat: rule, repeatDays: rule === 'weekly' ? days : 0,
      repeatAnchor: rule === value.repeat ? value.repeatAnchor : null, scheduleZone: zone, reminder });
    onClose();
  }
  return (
    <TaskDialog title={tr('重复与提醒')} className="task-schedule" onClose={() => { if (!busy) onClose(); }}>
      <header><DrawerIcon name="repeat-outline" size={24} /><h2>{tr('重复与提醒')}</h2>
        <button disabled={busy} aria-label={tr('关闭')} onClick={onClose}><DrawerIcon name="close" size={22} /></button>
      </header>
      <p className="task-schedule-title">{[title, date].filter(Boolean).join(' · ')}</p>
      <SettingsDropdown title={tr('重复频率')} value={tr(rules[rule])} disabled={busy}
        expanded={menu === 'rule'} toggle={() => setMenu('rule')} close={closeMenu}
        options={(Object.keys(rules) as RepeatRule[]).map(key => ({
          key, label: tr(rules[key]), icon: 'repeat-outline', checked: key === rule, select: () => setRule(key),
        }))}/>
      {rule === 'weekly' && <>
        <div>{tr('重复日期')}</div>
        <div className="task-weekdays">
          {order.map(i => <button key={i} disabled={busy} aria-label={tr(weekdays[i])}
            aria-pressed={!!(days & (1 << i))} onClick={() => setDays(prev => prev ^ (1 << i))}>
            {tr(weekdays[i]).replace(/^周/, '')}
          </button>)}
        </div>
      </>}
      <button className="task-editor-row" role="switch" aria-checked={enabled} disabled={busy}
        onClick={() => { setEnabled(!enabled); setError(''); }}>
        <span>{tr('到点提醒')}</span><i className="task-time-switch"/>
      </button>
      {enabled && <>
        <button className="task-editor-row" disabled={busy} onClick={() => setMenu('date')}>
          <span>{tr('提醒日期')}</span><em>{alertDay}</em>
        </button>
        <button className="prefs-row" aria-expanded={!!anchor} disabled={busy} onClick={e => setAnchor(e.currentTarget.getBoundingClientRect())}>
          <span>{tr('提醒时间')}</span><span className="prefs-value">{clock}</span><DrawerIcon name={anchor ? 'chevron-up' : 'chevron-down'} size={17} />
        </button>
        <SettingsDropdown title={tr('快捷提醒')} value={tr(preset || '选择预设')} disabled={busy}
          expanded={menu === 'preset'} toggle={() => setMenu('preset')} close={closeMenu}
          options={['10 分钟后', '明天 9 点'].map(key => ({
            key, label: tr(key), icon: 'alarm-outline', checked: key === preset, select: () => applyPreset(key),
          }))}/>
      </>}
      {error && <p role="alert">{error}</p>}
      <button className="task-primary" disabled={busy || (rule === 'weekly' && !days)} onClick={() => void save()}>
        {tr('保存时间安排')}
      </button>
      {menu === 'date' && <CalendarPicker value={alertDay} onClose={closeMenu}
        onSelect={day => { setAlertDay(day); setPreset(''); setError(''); }}/>}
      {anchor && <TimePickerPanel value={clock} anchor={anchor} onClose={() => setAnchor(null)}
        onConfirm={time => { setClock(time); setPreset(''); setError(''); }}/>}
    </TaskDialog>
  );
}
