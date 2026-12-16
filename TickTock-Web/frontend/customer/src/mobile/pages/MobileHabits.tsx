import { useWorkspaceRefresh } from '../../realtime/workspace';
import { useCallback, useEffect, useRef, useState } from 'react';
import { DrawerIcon } from '../components/DrawerIcon';
import { useToast } from '../../contexts/ToastContext';
import { HabitEditor, HabitIcon, WeeklyProgress } from '../components/HabitEditor';
import { TaskActions } from '../components/TaskActions';
import { DeleteTimer, TimerRetry } from '../components/TimerDialog';
import type { HabitCard } from '../habits';
import { tr } from '../language';
import { calendarDay } from '../local/habitProgress';
import { useWorkspace } from '../workspace';

function goalText(card: HabitCard) {
  if (card.countMode === 'weekly') return tr('每周任选 {0} 天', card.targetCount);
  return tr('{0} {1} 次 · {2} {3} 天', tr(card.countMode === 'daily' ? '每天' : '共'), card.targetCount,
    tr(card.dayMode === 'streak' ? '连续' : '累计'), card.targetDays);
}

function progressText(card: HabitCard) {
  if (card.completedAt) return tr(card.claimedAt ? '已完成' : card.reward ? '可领取奖励' : '目标已完成');
  return card.countMode === 'daily' ? tr('今日 {0}/{1} 次', card.todayCount, card.targetCount)
    : tr('累计 {0}/{1} 次', card.totalCount, card.targetCount);
}

function HabitTile({ card, busy, check, details, undo, remove }: {
  key?: string;
  card: HabitCard; busy: boolean; check: () => void; details: (source: DOMRect) => void; undo: () => void; remove: () => void;
}) {
  const target = useRef<HTMLButtonElement>(null);
  const ratio = Math.min(1, card.days / Math.max(1, card.targetDays), card.countMode === 'total' ? card.totalCount / card.targetCount : 1);
  return <TaskActions actions={[
    { label: '详情', disabled: busy, run: () => details(target.current!.getBoundingClientRect()) },
    { label: '撤销打卡', disabled: busy || !card.lastEntryId, run: undo },
    { label: '删除卡片', disabled: busy, danger: true, run: remove },
  ]}>
    <button ref={target} className="timer-card" onClick={check} aria-label={card.name}>
      <span className="timer-card-title">
        <span className="timer-badge" style={{ backgroundColor: card.color }}><HabitIcon icon={card.icon} /></span>
        <span><strong>{card.name}</strong>{goalText(card)}</span>
      </span>
      {card.countMode === 'weekly' ? <WeeklyProgress card={card} /> : <>
        <span className="timer-track"><span style={{ backgroundColor: card.color, width: ratio * 100 + '%' }} /></span>
        <span className="timer-spread"><span>{card.days}/{card.targetDays} {tr('天')}</span><em>{progressText(card)}</em></span>
      </>}
    </button>
  </TaskActions>;
}

export default function MobileHabits({ active = true }: { active?: boolean }) {
  const { client, profileId } = useWorkspace();
  const { showToast } = useToast();
  const [cards, setCards] = useState<HabitCard[]>([]);
  const [editor, setEditor] = useState<{ id?: string; source: DOMRect }>();
  const [removing, setRemoving] = useState<HabitCard>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(new Map<string, string>());
  const version = useRef(0);
  const lock = useRef(false);

  const load = useCallback(async (event?: Event | 'silent') => {
    const silent = event === 'silent';
    if (lock.current) return;
    const current = ++version.current;
    if (!silent) setLoading(true);
    try {
      const { data } = await client.get('/habits', { silent });
      if (!Array.isArray(data)) throw Error('Invalid habit list');
      if (current !== version.current) return;
      setCards(data);
      setError('');
    } catch {
      if (!silent && current === version.current) setError(tr('打卡卡片加载失败'));
    } finally {
      if (current === version.current) setLoading(false);
    }
  }, [client]);

  useWorkspaceRefresh(['habits'], () => load('silent'), active && !editor);
  useEffect(() => {
    if (!active || editor) return;
    void load();
    if (profileId) window.addEventListener('focus', load);
    window.addEventListener('ticktock:refresh-countdown', load);
    return () => {
      version.current++;
      window.removeEventListener('focus', load);
      window.removeEventListener('ticktock:refresh-countdown', load);
    };
  }, [active, editor, load, profileId]);

  useEffect(() => {
    if (!active || editor || !cards.length) return;
    const zones = new Map<string, string>(cards.map(card => [card.timeZone, card.today]));
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      for (const [zone, today] of zones) {
        if (calendarDay(new Date(), zone) !== today) {
          void load();
          break;
        }
      }
    }, 60000);
    return () => window.clearInterval(timer);
  }, [active, cards, editor, load]);

  function replace(card: HabitCard) {
    version.current++;
    setLoading(false);
    setCards(rows => rows.some(item => item.id === card.id)
      ? rows.map(item => item.id === card.id ? card : item) : [card, ...rows]);
  }

  async function change(card: HabitCard, action: 'check' | 'undo' | 'delete') {
    if (lock.current) return;
    if (action === 'check' && card.completedAt) {
      showToast(tr(card.reward && !card.claimedAt ? '目标已达成，进入详情领取奖励' : '打卡目标已完成'));
      return;
    }
    lock.current = true;
    version.current++;
    setBusy(true);
    const path = '/habits/' + card.id;
    try {
      if (action === 'delete') {
        await client.delete(path);
        setCards(rows => rows.filter(item => item.id !== card.id));
        showToast(tr('已删除卡片'), 'success');
      } else if (action === 'undo') {
        if (!card.lastEntryId) return;
        replace((await client.delete(path + '/check-ins/' + card.lastEntryId)).data);
        showToast(tr('已撤销最近一次打卡'), 'success');
      } else {
        // Reuse the same request ID if the server applied a check-in but its reply never arrived.
        const requestId = pending.current.get(card.id) || crypto.randomUUID();
        pending.current.set(card.id, requestId);
        const next: HabitCard = (await client.post(path + '/check-ins', { requestId })).data;
        replace(next);
        const unchanged = next.totalCount === card.totalCount && next.lastEntryId === card.lastEntryId;
        let message = '打卡成功';
        if (next.completedAt) message = next.reward && !next.claimedAt ? '目标已达成，进入详情领取奖励' : '打卡目标已完成';
        else if (unchanged) message = next.countMode === 'daily' ? '今日打卡次数已达标' : '今天已记入打卡';
        showToast(tr(message), 'success');
      }
      pending.current.delete(card.id);
    } catch {
      showToast(tr('操作失败，请重试'), 'error');
    } finally {
      lock.current = false;
      setLoading(false);
      setBusy(false);
    }
  }

  return <>
    <button aria-label={tr('添加打卡卡片')} onClick={e => setEditor({ source: e.currentTarget.getBoundingClientRect() })}
      className="task-fab timer-fab" disabled={busy}><DrawerIcon name="add" size={28} /></button>
    <main className="timer-scroller">
      <div className="timer-list">
        {error && <TimerRetry error={error} loading={loading} retry={load} />}
        {!cards.length && !loading && !error && <div className="habit-empty">
          <DrawerIcon name="calendar-outline" size={38} /><p>{tr('还没有打卡卡片')}</p>
        </div>}
        {cards.map(card => <HabitTile key={card.id} card={card} busy={busy} check={() => void change(card, 'check')}
          details={source => setEditor({ source, id: card.id })} undo={() => void change(card, 'undo')} remove={() => setRemoving(card)} />)}
      </div>
    </main>
    {editor && <HabitEditor card={cards.find(item => item.id === editor.id)} source={editor.source}
      close={() => setEditor(undefined)} changed={replace} />}
    {removing && <DeleteTimer title={tr('删除卡片')} message={tr('删除「{0}」及全部打卡记录？', removing.name)}
      close={() => setRemoving(undefined)} remove={() => change(removing, 'delete')} />}
  </>;
}
