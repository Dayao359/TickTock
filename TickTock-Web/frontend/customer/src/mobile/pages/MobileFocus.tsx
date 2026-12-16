import { accountKey } from '../../../../endpoints';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { DialIcon } from '../components/DialIcon';
import { useToast } from '../../contexts/ToastContext';
import { useAuth } from '../../store/AuthStore';
import { useTaskStore } from '../../store/TaskStore';
import { DrawerIcon } from '../components/DrawerIcon';
import { FocusCarousel } from '../components/FocusCarousel';
import { TimePickerPanel } from '../components/TimePickerPanel';
import { timerRepository, secondsLeft } from '../focusTimer';
import { tr } from '../language';
import type { Backup } from '../local/model';
import { useWorkspace } from '../workspace';
import './focus.css';

type FocusProps = { focusRequest?: { taskId: string; nonce: number } };
type Timer = NonNullable<Backup['timer']>;

function historyChanged() {
  window.dispatchEvent(new Event('ticktock:focus-history'));
}

function TaskPicker({ selected, select, close }: {
  selected: string | null;
  select: (value: string | null) => void;
  close: () => void;
}) {
  const { tasks } = useTaskStore();
  const dialog = useRef<HTMLDialogElement>(null);
  const closing = useRef(false);
  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  function dismiss() {
    if (closing.current) return;
    closing.current = true;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return close();
    dialog.current!.dataset.closing = 'true';
    const animation = dialog.current!.animate([{ transform: 'none' }, { transform: 'translateY(100%)' }],
      { duration: 180, easing: 'cubic-bezier(.333,0,.667,0)', fill: 'forwards' });
    animation.onfinish = close;
  }
  return (
    <dialog ref={dialog} className="dial-picker" aria-label={tr('选择任务')}
      onCancel={e => { e.preventDefault(); dismiss(); }}
      onClick={e => { if (e.target === e.currentTarget && e.clientY < e.currentTarget.getBoundingClientRect().top) dismiss(); }}>
      <h2>{tr('选择任务')}</h2>
      <div>
        <button type="button" onClick={() => { select(null); dismiss(); }}>{tr('不关联任务')}</button>
        {tasks.filter(t => !t.deleted && !t.completed).map(task => (
          <button key={task.id} type="button" aria-pressed={selected === task.id}
            onClick={() => { select(task.id); dismiss(); }}>{task.title}</button>
        ))}
      </div>
    </dialog>
  );
}

async function notifyFinished(id: string, task?: string) {
  const title = tr('专注结束');
  void new Audio(new URL('../alarm.wav', import.meta.url).href).play().catch(() => {});
  navigator.vibrate?.([200, 100, 200]);
  if (!('Notification' in window) || Notification.permission !== 'granted') return false;
  try {
    const options = { body: task, icon: '/ticktock-192.png', tag: 'focus-' + id };
    if (navigator.serviceWorker?.controller) {
      const registration = await navigator.serviceWorker.ready;
      await registration.showNotification(title, options);
    } else new Notification(title, options);
    return true;
  } catch {
    return false;
  }
}

export default function MobileFocus({ focusRequest }: FocusProps) {
  const { tasks } = useTaskStore();
  const { client, profileId } = useWorkspace();
  const { user } = useAuth();
  const { showToast } = useToast();
  const identity = profileId || user?.id || '';
  const repo = useMemo(() => timerRepository(profileId, identity, client), [profileId, identity, client]);
  const [timer, setTimer] = useState<Timer | null>(null);
  const [duration, setDuration] = useState(25 * 60);
  const [completed, setCompleted] = useState(false);
  const [ready, setReady] = useState(false);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [taskPicker, setTaskPicker] = useState(false);
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const [, setDisplayedSecond] = useState(0);
  const busy = useRef(false);
  const request = useRef<number | undefined>(undefined);
  const revision = useRef<symbol | null>(null);
  const currentRepo = useRef(repo);
  const selectedTask = tasks.find(t => t.id === selectedTaskId);
  const taskTitle = selectedTask?.title;

  const upload = useCallback(() => {
    // Failed uploads stay in the account queue until the next resume or network change.
    void repo.upload(() => currentRepo.current === repo, historyChanged).catch(() => {});
  }, [repo]);

  const publish = useCallback((next: Timer | null) => {
    setTimer(next);
    if (next) {
      setDuration(next.duration);
      setSelectedTaskId(next.taskId);
      setCompleted(false);
      setTaskPicker(false);
      setAnchor(null);
    }
  }, []);

  useEffect(() => {
    setReady(false);
    setSelectedTaskId(null);
    setDuration(25 * 60);
    setCompleted(false);
    setTimer(null);
    request.current = undefined;
    currentRepo.current = repo;
    const restore = async () => {
      if (busy.current || !identity) return;
      const current = Symbol();
      revision.current = current;
      try {
        const next = await repo.load();
        if (current !== revision.current) return;
        publish(next);
        setReady(true);
        upload();
      } catch {
        if (current === revision.current) showToast(tr('无法读取专注计时'), 'error');
      }
    };
    const resume = () => { if (document.visibilityState === 'visible') void restore(); };
    const sync = (e: StorageEvent) => { if (e.key === repo.key) void restore(); };
    void restore();
    window.addEventListener('online', upload);
    window.addEventListener('storage', sync);
    window.addEventListener('pageshow', resume);
    document.addEventListener('visibilitychange', resume);
    return () => {
      currentRepo.current = null;
      revision.current = null;
      busy.current = false;
      window.removeEventListener('online', upload);
      window.removeEventListener('storage', sync);
      window.removeEventListener('pageshow', resume);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [repo, identity, publish, showToast, upload]);

  useEffect(() => {
    if (!ready || !focusRequest || request.current === focusRequest.nonce) return;
    request.current = focusRequest.nonce;
    if (timer) {
      if (timer.taskId !== focusRequest.taskId) showToast(tr('请先结束当前专注'));
      return;
    }
    setSelectedTaskId(focusRequest.taskId);
    setCompleted(false);
  }, [focusRequest, ready, timer, showToast]);

  const apply = useCallback(async (command: 'start' | 'pause' | 'stop' | 'finish') => {
    if (!ready || busy.current) return;
    busy.current = true;
    const current = Symbol();
    revision.current = current;
    try {
      if (command === 'start' && 'Notification' in window && Notification.permission === 'default') {
        try { await Notification.requestPermission(); } catch { /* In-page reminders remain available. */ }
        if (current !== revision.current) return;
      }
      const result = await repo.apply(command, duration, selectedTaskId, timer);
      if (current !== revision.current) return;
      publish(result.timer);
      const expired = !!result.session?.completed && command !== 'stop';
      setCompleted(!profileId && expired);
      if (expired && timer) {
        void notifyFinished(timer.id, taskTitle).then(sent => {
          if (!sent) showToast(tr('专注结束'), 'success');
        });
      }
      if (profileId && result.session) historyChanged();
      upload();
    } catch {
      if (current === revision.current) showToast(tr('计时状态未保存，请重试'), 'error');
    } finally {
      if (current === revision.current) busy.current = false;
    }
  }, [ready, repo, timer, duration, selectedTaskId, taskTitle, profileId, publish, showToast, upload]);

  useEffect(() => {
    if (timer?.status !== 'running' || !ready) return;
    let nextAttempt = 0;
    function update() {
      const remaining = secondsLeft(timer!);
      setDisplayedSecond(remaining);
      if (!remaining && Date.now() >= nextAttempt) {
        nextAttempt = Date.now() + 5000;
        void apply('finish');
      }
    }
    const interval = window.setInterval(update, 250);
    update();
    return () => clearInterval(interval);
  }, [timer, apply, ready]);

  const status = timer?.status ?? 'idle';
  const running = status === 'running';
  const seconds = timer ? secondsLeft(timer) : completed ? 0 : duration;
  function chooseDuration(value: number) {
    setDuration(value);
    setCompleted(false);
  }

  return (
    <div className="dial-screen">
      <main>
        <FocusCarousel key={identity} identity={profileId || accountKey(identity)} seconds={seconds} duration={duration} status={status} onEdit={setAnchor} />
        <section className="dial-options">
          {!timer && <div className="dial-presets">
            {[5, 10, 25, 45, 60].map(minutes => (
              <button key={minutes} type="button" aria-pressed={duration === minutes * 60}
                onClick={() => chooseDuration(minutes * 60)}>{minutes}min</button>
            ))}
          </div>}
          <button type="button" className="dial-task" disabled={!!timer} onClick={() => setTaskPicker(true)}>
            <DrawerIcon name="document-text-outline" size={18} />
            <span>{taskTitle ?? tr('选择关联任务（可选）')}</span>
            {!timer && <DrawerIcon name="chevron-down" size={16} />}
          </button>
        </section>
      </main>
      <div className="dial-controls">
        <button type="button" disabled={!ready} data-state={status}
          aria-label={running ? tr('暂停专注') : timer ? tr('继续专注') : tr('开始专注')}
          onClick={() => void apply(running ? 'pause' : 'start')}>
          <DialIcon name={running ? 'pause' : 'play'} size={28} />
        </button>
        {timer && <button type="button" aria-label={tr('停止专注')} onClick={() => void apply('stop')}>
          <DialIcon name="stop" size={28} />
        </button>}
      </div>
      {anchor && !timer && <TimePickerPanel anchor={anchor} duration
        value={Math.floor(duration / 60) + ':' + duration % 60}
        secondaryLabel={tr('取消')} onClose={() => setAnchor(null)}
        onConfirm={time => {
          const [minutes, seconds] = time.split(':').map(Number);
          chooseDuration(minutes * 60 + seconds);
        }} />}
      {taskPicker && <TaskPicker selected={selectedTaskId} select={setSelectedTaskId} close={() => setTaskPicker(false)} />}
    </div>
  );
}
