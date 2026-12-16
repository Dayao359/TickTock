import { Fragment, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from 'motion/react';
import { DrawerIcon } from '../components/DrawerIcon';
import { tr } from '../language';
import { TaskActions, type CardAction } from '../components/TaskActions';
import { useTaskStore } from '../../store/TaskStore';
import { MobileTaskCard } from '../components/MobilePrimitives';
import { ConfirmAction, TaskInputDialog, type TaskInput } from '../components/MobileTaskEditor';

interface MobileTasksProps {
  activeFilter: string;
  backProgress?: number;
  query: string;
  onQueryChange: (value: string) => void;
  onFilter: (id: string) => void;
  onOpenTask: (taskId: string, source?: HTMLElement) => void;
  onFocus: (taskId: string) => void;
}

const BASE_FILTERS = [
  { id: 'lists', label: '清单', empty: '还没有清单', icon: 'folder-open-outline' },
  { id: 'today', label: '今日', empty: '今天没有待办任务', icon: 'sunny-outline' },
  { id: 'done', label: '已完成', empty: '还没有已完成的任务', icon: 'checkmark-done-outline' },
  { id: 'trash', label: '回收站', empty: '回收站为空', icon: 'trash-outline' },
];

function ListProgress({ completed, total, color }: { completed: number; total: number; color: string }) {
  const percent = total ? Math.round((100 * completed) / total) : 0;
  return (
    <span className="list-progress" aria-hidden="true">
      <svg viewBox="0 0 44 44" fill="none" strokeWidth="3">
        <circle className="progress-track" cx="22" cy="22" r="19" />
        {percent > 0 && (
          <circle
            cx="22"
            cy="22"
            r="19"
            pathLength="100"
            stroke={color || '#3B82F6'}
            strokeDasharray={percent + ' 100'}
            strokeLinecap="round"
            transform="rotate(-90 22 22)"
          />
        )}
      </svg>
      {percent}%
    </span>
  );
}

export default function MobileTasks(props: MobileTasksProps) {
  const { activeFilter, onFilter } = props;
  const { tasks, groups } = useTaskStore();
  const counts = useMemo(() => {
    const totals = new Map<string, { completed: number; total: number }>();
    const tabs: Record<string, number> = { lists: groups.length, today: 0, done: 0, trash: 0 };
    const today = new Date().toLocaleDateString('sv-SE');
    for (const task of tasks) {
      if (task.deleted) { tabs.trash++; continue; }
      if (task.completed) tabs.done++;
      if (task.date === today) tabs.today++;
      if (!task.groupId) continue;
      const count = totals.get(task.groupId) ?? { completed: 0, total: 0 };
      count.total++;
      if (task.completed) count.completed++;
      totals.set(task.groupId, count);
    }
    return { totals, tabs };
  }, [tasks, groups]);
  const isList = activeFilter === 'lists' || !BASE_FILTERS.some(item => item.id === activeFilter);
  const selectedFilter = isList ? 'lists' : activeFilter;
  return (
    <div className="task-screen bg-app-bg">
      <div className="task-filter-bar" aria-label={tr('任务筛选')} data-horizontal>
        <span className="task-filter-lens" style={{
          transform: 'translateX(' + Math.max(0, BASE_FILTERS.findIndex(item => item.id === selectedFilter)) * 100 + '%)',
        }}/>
        {BASE_FILTERS.map(item => {
          const count = counts.tabs[item.id];
          return <button key={item.id} type="button" data-filter={item.id} data-digits={String(count).length} aria-pressed={selectedFilter === item.id} onClick={() => onFilter(item.id)}>
            <span>{tr(item.label)}</span>{count > 0 && <small>{count}</small>}
          </button>;
        })}
      </div>
      {isList ? <ListSlide {...props} counts={counts} /> :
        <Fragment key={activeFilter}><TaskPage {...props} counts={counts} /></Fragment>}
    </div>
  );
}

type PageProps = MobileTasksProps & {
  counts: { tabs: Record<string, number>; totals: Map<string, { completed: number; total: number }> };
};

// Keep the directory in place so a cancelled swipe can reveal the same rows
// and scroll position as a completed Back gesture.
function ListSlide(props: PageProps) {
  const { activeFilter, backProgress = 0 } = props;
  const open = activeFilter !== 'lists';
  const [last, setLast] = useState(open ? activeFilter : undefined);
  if (open && last !== activeFilter) setLast(activeFilter);
  const reduced = useReducedMotion();
  const progress = useMotionValue(0);
  const scrubbing = useRef(false);
  const behind = useTransform(progress, p => -30 * Math.min(1, p) + '%');
  const blur = useTransform(progress, p => 'blur(' + 6 * Math.max(0, (p - .1) / .9) + 'px)');
  const left = useTransform(progress, p => Math.max(0, 1 - p) * 100 + '%');
  const radius = useTransform(progress, p => 17 * Math.max(0, Math.min(1, p * 10, (1 - p) * 10)));
  useLayoutEffect(() => {
    if (reduced) { progress.jump(open ? 1 : 0); return; }
    if (open && backProgress) {
      scrubbing.current = true;
      progress.jump(1 - backProgress);
      return;
    }
    const restore = open && scrubbing.current;
    scrubbing.current = false;
    const motion = animate(progress, open ? 1 : 0, restore
      ? { type: 'spring', stiffness: 340, damping: 32, velocity: 0 }
      : { duration: .31, ease: [.215, .61, .355, 1], onComplete: () => { if (!open) setLast(undefined); } });
    return () => motion.stop();
  }, [backProgress, open, reduced, progress]);

  return <main className="task-content task-stack">
    <motion.div className="list-layer" inert={open} aria-hidden={open}
      style={{ x: behind, filter: reduced ? 'none' : blur }}>
      <TaskPage {...props} activeFilter="lists" layered />
    </motion.div>
    {last && (open || !reduced) && <motion.div className="list-layer" inert={!open} aria-hidden={!open}
      style={{ x: left, borderTopLeftRadius: radius, borderBottomLeftRadius: radius }}>
      <Fragment key={last}><TaskPage {...props} activeFilter={last} layered /></Fragment>
    </motion.div>}
  </main>;
}

function TaskPage({ activeFilter, query, onQueryChange, onFilter, onOpenTask, onFocus, counts, layered }: PageProps & { layered?: boolean }) {
  const Body = layered ? 'div' : 'main';
  const {
    groups, deleteGroup, emptyTrash, getTasksByFilter, toggleComplete, saveTask, permanentDeleteTask,
  } = useTaskStore();
  const [batch, setBatch] = useState<string[] | null>(null);
  const [input, setInput] = useState<TaskInput | null>(null);
  const [confirm, setConfirm] = useState<{ title: string; message: string; confirm: string; run: () => void } | null>(null);
  const [undoIds, setUndoIds] = useState<string[]>([]);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const group = groups.find(g => g.id === activeFilter);
  const section = BASE_FILTERS.find(f => f.id === activeFilter);
  const emptyIcon = section?.icon ?? 'document-outline';
  const visibleTasks = useMemo(() => {
    const key = query.trim().toLowerCase();
    return getTasksByFilter(activeFilter).filter(t => group || !key ||
      t.title.toLowerCase().includes(key) || t.tags.some(tag => tag.toLowerCase().includes(key)));
  }, [activeFilter, getTasksByFilter, group, query]);
  const selected = visibleTasks.filter(task => batch?.includes(task.id)).map(task => task.id);
  const completed = visibleTasks.filter(task => task.completed).length;
  const percent = visibleTasks.length ? Math.round(completed * 100 / visibleTasks.length) : 0;
  function choose(id: string) {
    if (!busy) setBatch(current => current?.includes(id) ? current.filter(key => key !== id) : [...(current ?? []), id]);
  }
  async function trash(ids: string[], restore = false) {
    if (!ids.length || busy) return;
    setBusy(true);
    const changed: string[] = [], failed: string[] = [];
    for (let i = 0; i < ids.length; i += 4) {
      const chunk = ids.slice(i, i + 4);
      const results = await Promise.all(chunk.map(id => saveTask(id, {
        deleted: !restore, deletedAt: restore ? undefined : new Date().toISOString(),
      })));
      chunk.forEach((id, index) => (results[index] ? changed : failed).push(id));
    }
    setBusy(false);
    if (group) {
      setUndoIds(restore ? failed : changed);
      setBatch(!restore && failed.length ? failed : null);
      const action = tr(restore ? '恢复' : '移入回收站');
      setNotice(failed.length
        ? tr('已{0} {1} 项，{2} 项失败，可重试', action, changed.length, failed.length)
        : tr('已{0} {1} 项', action, changed.length));
    } else setNotice(failed.length ? tr('操作失败，请稍后重试') : '');
  }
  function create(origin: DOMRect) {
    if (activeFilter === 'today') onQueryChange('');
    setNotice('');
    setInput(activeFilter === 'lists' ? { kind: 'createList', origin } : { kind: 'createTask', origin, groupId: group?.id });
  }
  function confirmDelete(id: string) {
    setConfirm({
      title: tr('永久删除'), message: tr('此操作不可撤销，确认删除？'), confirm: tr('删除'),
      run: () => void permanentDeleteTask(id),
    });
  }
  return (
    <div className="task-pane" data-directory={activeFilter === 'lists'} data-list-detail={!!group} data-list-blocked={!!batch || busy}>
      {!batch && (group || activeFilter === 'lists' || activeFilter === 'today') &&
        <button type="button" className="task-fab" aria-label={tr(activeFilter === 'lists' ? '新建清单' : group ? '添加清单任务' : '新建任务')}
          onClick={e => create(e.currentTarget.getBoundingClientRect())}><DrawerIcon name="add" size={28}/></button>}
      <Body key={group?.id ?? activeFilter} className={'task-content' + (group ? ' task-list-detail' : '')}>
        {!group && activeFilter !== 'lists' && <label className="task-search">
          <DrawerIcon name="search-outline" size={18}/><input type="search" aria-label={tr('搜索')} placeholder={tr('搜索任务…')} value={query}
            onChange={e => onQueryChange(e.target.value)}/>
          {!!query && <button aria-label={tr('清空搜索')} onClick={() => onQueryChange('')}><DrawerIcon name="close-circle" size={18}/></button>}
        </label>}
        <div className="task-scroller">
          <div className="task-rows">
            {group && (
              <div className="task-list-heading">
                <button aria-label={tr(batch ? '取消多选' : '返回清单首页')} disabled={busy}
                  data-exit-selection={batch ? 'true' : undefined}
                  onClick={() => batch ? setBatch(null) : onFilter('lists')}>
                  <DrawerIcon name={batch ? 'close' : 'chevron-back'} size={22}/>
                </button>
                <h2>{group.label}</h2>
                <div role="progressbar" aria-label={tr('{0}，共 {1} 个任务，已完成 {2} 个', group.label, visibleTasks.length, completed)} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
                  <div style={{ width: percent + '%' }}/>
                </div>
              </div>
            )}
            {activeFilter === 'lists' ? <>
              {groups.map(g => {
                const { completed, total } = counts.totals.get(g.id) ?? { completed: 0, total: 0 };
                return <div key={g.id}><TaskActions actions={[
                  { label: '重命名', run: () => setInput({ kind: 'renameList', group: g }) },
                  { label: '删除', danger: true, run: () => setConfirm({
                    title: tr('删除清单'), message: tr('删除「{0}」？清单里的任务会保留在无分组中。', g.label),
                    confirm: tr('删除'), run: () => void deleteGroup(g.id),
                  }) },
                ]}>
                  <button className="task-list-card" aria-label={tr('{0}，共 {1} 个任务，已完成 {2} 个', g.label, total, completed)} onClick={() => onFilter(g.id)}>
                    <ListProgress completed={completed} total={total} color={g.color}/>
                    <span className="min-w-0 flex-1 text-left line-clamp-3 break-words">{g.label}</span>
                    <span className="task-list-count">{completed}/{total}</span>
                  </button>
                </TaskActions></div>;
              })}
              {!groups.length && <div className="task-empty"><DrawerIcon name="folder-open-outline" size={48}/><p>{tr('还没有清单')}</p></div>}
            </> : visibleTasks.length === 0 ? (
              <div className="task-empty">
                <DrawerIcon name={emptyIcon} size={48}/><p>{tr(group ? '清单为空' : section?.empty || '还没有任务')}</p>
                {group && <button onClick={e => create(e.currentTarget.getBoundingClientRect())}>{tr('创建第一个任务')}</button>}
              </div>
            ) : visibleTasks.map(task => {
              const card = <MobileTaskCard task={task} inList={!!group} selected={batch ? batch.includes(task.id) : undefined}
                onPress={batch ? choose : onOpenTask} onToggleComplete={batch ? choose : toggleComplete}
                onDelete={task.deleted ? confirmDelete : undefined}/>;
              if (batch) return <div key={task.id}>{card}</div>;
              const actions: CardAction[] = task.deleted ? [
                { label: '恢复', run: () => void trash([task.id], true) },
                { label: '永久删除', danger: true, run: () => confirmDelete(task.id) },
              ] : [
                { label: '重命名', run: () => setInput({ kind: 'renameTask', task }) },
                { label: '删除', danger: true, run: () => void trash([task.id]) },
              ];
              if (group) actions.push({ label: '批量删除', run: () => { setBatch([task.id]); setNotice(''); } });
              if (activeFilter === 'today' && !task.completed) actions.unshift({ label: '进入专注', run: () => onFocus(task.id) });
              return <div key={task.id}><TaskActions actions={actions}>{card}</TaskActions></div>;
            })}
          </div>
        </div>
      </Body>
      {activeFilter === 'trash' && counts.tabs.trash > 0 &&
          <button className="trash-clear" onClick={() => setConfirm({
            title: tr('清空回收站'), message: tr('将永久删除所有回收站中的任务，确认？'), confirm: tr('清空'), run: () => void emptyTrash(),
          })}><DrawerIcon name="trash-outline" size={16}/>{tr('清空回收站')}</button>}
      {(batch || notice) && <div className="task-batch-tools" data-selecting={!!batch}>
        {notice && <div role="status"><span>{notice}</span>
          {!!undoIds.length && <button disabled={busy} onClick={() => void trash(undoIds, true)}>{tr('撤销')}</button>}
        </div>}
        {batch && <div>
          <span>{tr('已选 {0} 项', selected.length)}</span>
          <button disabled={busy} onClick={() => setBatch(selected.length === visibleTasks.length ? [] : visibleTasks.map(t => t.id))}>
            {tr(selected.length === visibleTasks.length ? '取消全选' : '全选')}
          </button>
          <button className="task-danger" disabled={busy || !selected.length} onClick={() => void trash(selected)}>{tr('删除')}</button>
        </div>}
      </div>}
      {input && <TaskInputDialog action={input} onClose={() => setInput(null)}/>}
      {confirm && <ConfirmAction title={confirm.title} message={confirm.message} confirm={confirm.confirm}
        onConfirm={confirm.run} onClose={() => setConfirm(null)}/>}
    </div>
  );
}
