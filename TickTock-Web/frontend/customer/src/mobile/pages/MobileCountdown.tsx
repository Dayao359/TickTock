import { useWorkspaceRefresh } from '../../realtime/workspace';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { DrawerIcon } from '../components/DrawerIcon';
import { create } from 'zustand';
import type { CountdownEvent } from '@ticktock/shared-types/customer';
import { useToastStore } from '../../contexts/ToastContext';
import { CalendarPicker } from '../components/TaskSchedule';
import { TimePickerPanel } from '../components/TimePickerPanel';
import { TaskActions } from '../components/TaskActions';
import { DeleteTimer, TimerDialog, TimerRetry } from '../components/TimerDialog';
import { countdownDate, countdownTarget } from '../countdownDate';
import { tr } from '../language';
import { useWorkspace, type WorkspaceClient } from '../workspace';
import MobileHabits from './MobileHabits';

const colors = ['#34756B', '#447DC3', '#B95C47', '#AB7833', '#9065AC', '#62728A'];
const labels = ['绿色', '蓝色', '红色', '棕色', '紫色', '灰色'];
const path = '/countdown-events';
const byDate = (a: CountdownEvent, b: CountdownEvent) => Date.parse(a.targetDate) - Date.parse(b.targetDate);

type CountdownState = {
  client?: WorkspaceClient;
  events: CountdownEvent[];
  loading: boolean;
  error: string;
};
const empty: CountdownState = { events: [], loading: false, error: '' };
const useCountdowns = create<CountdownState>(() => empty);

async function refresh(client: WorkspaceClient, silent = false) {
  if (useCountdowns.getState().client !== client) return;
  useCountdowns.setState(silent ? {} : { loading: true });
  const request = useCountdowns.getState();
  try {
    const { data } = await client.get(path, { silent });
    if (!Array.isArray(data)) throw Error('Invalid countdown list');
    if (useCountdowns.getState() === request) {
      useCountdowns.setState({ events: [...data].sort(byDate), error: '', loading: false });
    }
  } catch {
    if (silent && useCountdowns.getState() === request) useCountdowns.setState({ loading: false });
    else if (useCountdowns.getState() === request) useCountdowns.setState({ error: tr('倒计时加载失败'), loading: false });
  }
}

function updateEvents(client: WorkspaceClient, id: string, saved?: CountdownEvent) {
  const store = useCountdowns.getState();
  if (store.client !== client) return;
  const events = store.events.filter(event => event.id !== id);
  if (saved) events.push(saved);
  useCountdowns.setState({ events: events.sort(byDate), loading: false });
}

async function ring(event: CountdownEvent, identity: string) {
  const body = event.title;
  const title = tr('倒计时已到达');
  useToastStore.getState().showToast(title + ' · ' + body);
  void new Audio(new URL('../alarm.wav', import.meta.url).href).play().catch(() => undefined);
  navigator.vibrate?.([200, 100, 200]);
  if ('Notification' in window && Notification.permission === 'granted') {
    try {
      const options = { body, icon: '/ticktock-192.png', tag: 'countdown/' + identity + '/' + event.id };
      if (navigator.serviceWorker?.controller) {
        const registration = await navigator.serviceWorker.ready;
        await registration.showNotification(title, options);
      } else new Notification(title, options);
    } catch {
      // Mobile browsers may allow notifications only through a registered service worker.
    }
  }
}

// Keep the alarm lifecycle independent of the visible tab. Only explicit alarm dates are scheduled.
export function CountdownAlarms({ identity }: { identity: string; key?: string }) {
  const { client, profileId } = useWorkspace();
  useWorkspaceRefresh(['countdown-events'], () => refresh(client, true));
  const events = useCountdowns(state => state.events);
  useLayoutEffect(() => {
    useCountdowns.setState({ ...empty, client }, true);
    const reload = () => void refresh(client);
    reload();
    if (profileId) window.addEventListener('focus', reload);
    window.addEventListener('ticktock:refresh-countdown', reload);
    return () => {
      window.removeEventListener('focus', reload);
      window.removeEventListener('ticktock:refresh-countdown', reload);
      useCountdowns.setState(empty, true);
    };
  }, [identity, client, profileId]);

  useEffect(() => {
    if (!identity || events !== useCountdowns.getState().events) return;
    const start = Date.now();
    const queue = events.map(event => ({ event, end: countdownDate(event.targetDate).end }))
      .filter(item => item.end !== null && item.end > start);
    let timer: number;
    function schedule() {
      window.clearTimeout(timer);
      while (queue.length && queue[0].end <= Date.now()) {
        const { event } = queue.shift()!;
        void ring(event, identity);
      }
      if (queue.length) timer = window.setTimeout(schedule, Math.min(2147483647, queue[0].end - Date.now()));
    }
    schedule();
    document.addEventListener('visibilitychange', schedule);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', schedule);
    };
  }, [events, identity]);
  return null;
}

type Editor = { event?: CountdownEvent; source: DOMRect };

function CountdownEditor({ event, source, close }: Editor & { close: () => void }) {
  const { client } = useWorkspace();
  const [title, setTitle] = useState(event?.title || '');
  const [day, setDay] = useState(() => countdownDate(event?.targetDate).day);
  const [time, setTime] = useState(() => countdownDate(event?.targetDate).time);
  const [alarm, setAlarm] = useState<DOMRect>();
  const [calendar, setCalendar] = useState(false);
  const [color, setColor] = useState(event?.color || colors[0]);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);

  async function save() {
    if (lock.current || saved || !title.trim() || !day) return;
    const targetDate = countdownTarget(day, time, event?.targetDate);
    const changedAlarm = time && targetDate !== event?.targetDate;
    if (!targetDate || (changedAlarm && Date.parse(targetDate) <= Date.now())) {
      setError(tr('请选择有效的未来响铃时间'));
      return;
    }
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      if (changedAlarm && 'Notification' in window && Notification.permission === 'default') {
        void Notification.requestPermission().catch(() => undefined);
      }
      const body = { title: title.trim(), color, targetDate };
      const { data } = event ? await client.put(path + '/' + event.id, body) : await client.post(path, body);
      updateEvents(client, data.id, data);
      setSaved(true);
    } catch {
      setError(tr(event ? '保存失败，请重试' : '创建失败，请重试'));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return <TimerDialog title={tr(event ? '编辑倒计时' : '新建倒计时')} kind="countdown" source={source}
    onClose={close} busy={busy} saved={saved}>
    <form className="timer-fields timer-events-form" onSubmit={e => { e.preventDefault(); void save(); }}>
      <label htmlFor="timer-event-title">{tr('事件名称')}</label>
      <input className="timer-input" id="timer-event-title" value={title} maxLength={200}
        placeholder={tr('事件名称')} onChange={e => setTitle(e.target.value)} />
      <strong>{tr('目标日期')}</strong>
      <button type="button" className="timer-input timer-spread" aria-label={tr('选择日期') + ' ' + day}
        aria-expanded={calendar} onClick={() => setCalendar(true)}>
        <span className={day ? '' : 'timer-muted'}>{day || tr('选择日期')}</span><DrawerIcon name="calendar-outline" size={20} />
      </button>
      <button type="button" className="timer-alarm timer-spread" aria-expanded={!!alarm}
        onClick={e => setAlarm(e.currentTarget.getBoundingClientRect())}>
        {tr('响铃时间')}<span>{time || tr('不响铃')}<DrawerIcon name={alarm ? 'chevron-up' : 'chevron-down'} size={17} /></span>
      </button>
      <strong>{tr('选择颜色')}</strong>
      <div className="timer-colors" role="radiogroup" aria-label={tr('选择颜色')}>
        {colors.map((item, index) => <button key={item} type="button" role="radio" aria-label={tr(labels[index])}
          aria-checked={color === item} onClick={() => setColor(item)}>
          <i style={{ backgroundColor: item }}>{color === item && <DrawerIcon name="checkmark" size={17} />}</i>
        </button>)}
      </div>
      {error && <p className="timer-error" role="alert">{error}</p>}
      <button className="timer-submit" disabled={busy || saved || !title.trim() || !day}>
        {tr(busy ? '保存中…' : event ? '保存' : '创建')}
      </button>
    </form>
    {calendar && <CalendarPicker value={day} onSelect={setDay} onClose={() => setCalendar(false)} />}
    {alarm && <TimePickerPanel anchor={alarm} value={time} onConfirm={setTime} onClose={() => setAlarm(undefined)}
      secondaryLabel={tr('不响铃')} onSecondary={() => setTime('')} />}
  </TimerDialog>;
}

function CountdownCard({ event, now, edit, remove }: {
  key?: string;
  event: CountdownEvent; now: number; edit: (editor: Editor) => void; remove: () => void;
}) {
  const card = useRef<HTMLElement>(null);
  const { day, time } = countdownDate(event.targetDate);
  const diff = Date.parse(event.targetDate) - now;
  const color = event.color || '#5B5FEF';
  const values = [Math.floor(diff / 86400000), Math.floor(diff / 3600000) % 24,
    Math.floor(diff / 60000) % 60, Math.floor(diff / 1000) % 60];
  return <TaskActions actions={[
    { label: '编辑', run: () => edit({ event, source: card.current!.getBoundingClientRect() }) },
    { label: '删除', danger: true, run: remove },
  ]}>
    <section ref={card} className="timer-card events" tabIndex={0} aria-label={event.title}>
      <div className="timer-card-title">
        <span className="timer-badge" style={{ backgroundColor: color }}><DrawerIcon name="hourglass-outline" size={24} /></span>
        <div><strong>{event.title}</strong>{time ? day + ' · ' + time + ' ' + tr('响铃') : day}</div>
      </div>
      {diff > 0 ? <div className="timer-units" style={{ color }}>
        {['天', '时', '分', '秒'].map((label, index) => <span key={label}>
          {String(values[index]).padStart(2, '0')}<small>{tr(label)}</small>
        </span>)}
      </div> : <p style={{ color }}>{tr('已到达')}</p>}
    </section>
  </TaskActions>;
}

function CountdownList({ active }: { active: boolean }) {
  const { client } = useWorkspace();
  const { events, loading, error } = useCountdowns();
  const [now, setNow] = useState(Date.now);
  const [editor, setEditor] = useState<Editor>();
  const [removing, setRemoving] = useState<CountdownEvent>();
  useEffect(() => {
    if (!active) return;
    void refresh(client);
    const tick = () => setNow(Date.now());
    const frame = requestAnimationFrame(tick);
    const interval = window.setInterval(tick, 1000);
    return () => {
      cancelAnimationFrame(frame);
      window.clearInterval(interval);
    };
  }, [active, client]);

  async function remove(event: CountdownEvent) {
    try {
      await client.delete(path + '/' + event.id);
      updateEvents(client, event.id);
    } catch {
      useToastStore.getState().showToast(tr('删除失败，请重试'), 'error');
    }
  }

  return <>
    <button type="button" className="task-fab timer-fab" aria-label={tr('添加倒计时')}
      onClick={e => setEditor({ source: e.currentTarget.getBoundingClientRect() })}><DrawerIcon name="add" size={28} /></button>
    <main className="timer-scroller">
      <div className="timer-list events">
        {error && <TimerRetry loading={loading} error={error} retry={() => void refresh(client)} />}
        {!events.length && !error && !loading && <div className="timer-empty">
          <DrawerIcon name="hourglass-outline" size={56} /><p>{tr('暂无倒计时事件')}</p>
        </div>}
        {events.map(event => <CountdownCard key={event.id} event={event} now={now} edit={setEditor} remove={() => setRemoving(event)} />)}
      </div>
    </main>
    {editor && <CountdownEditor {...editor} close={() => setEditor(undefined)} />}
    {removing && <DeleteTimer title={tr('确认删除')} message={tr('确定要删除倒计时「{0}」吗？', removing.title)}
      close={() => setRemoving(undefined)} remove={() => remove(removing)} />}
  </>;
}

export default function MobileCountdown({ active, section, setSection }: {
  active: boolean; section: string; setSection: (section: string) => void;
}) {
  return <div className="timer-screen bg-app-bg">
    <div className="mobile-segments">
      {['打卡', '倒计时'].map(name => <button key={name} aria-pressed={section === name} onClick={() => setSection(name)}>
        {tr(name)}
      </button>)}
    </div>
    {section === '打卡' ? <MobileHabits active={active} /> : <CountdownList active={active} />}
  </div>;
}
