import { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { PlanContext } from '../useDailyPlan';
import { RoutineContext } from '../routines';
import { useWorkspaceStore } from '@/state/workspace/useWorkspaceStore';
import { Keyboard, Pressable, StyleSheet, Text, View, type ScrollView, type TextInput } from 'react-native';
import type { GlassItem } from '@/shared/components/ui/glassActionTypes';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { workspaceGeneration } from '@/features/local/context';
import { openTaskFocus } from '@/features/focus/taskFocus';
import type { Task } from '@/shared/types';
import { useTranslation } from '@/shared/i18n';
import { showToast } from '@/shared/components/ui/Toast';
import { runTaskOperation, type TaskUndo, type Operation } from '../taskOperations';
import { runTrashOperation } from '../trashOperations';
import { taskAddButtonPosition } from '../taskLayout';
import TaskActionDialog, { type TaskActionRequest, type TaskActionResult } from './TaskActionDialog';
import { SelectAll } from './SelectAll';
import { useTaskBack } from './taskBack';

type Options = {
  active: boolean;
  scroll?: React.RefObject<ScrollView | null>;
  rows: Task[];
  trash?: boolean;
  retain?: (id: string) => void;
  inPlanner?: boolean;
  onPlanned?: (id: string) => void;
};

type PendingToggle = { repeat: boolean; saved: Promise<TaskUndo | undefined> };

function useStepKeyboard(scroll: Options['scroll'], active: boolean) {
  const [input, onStepFocus] = useState<TextInput | null>(null);
  const [stepInset, setInset] = useState(0);
  useEffect(() => {
    if (!input || !active || !scroll) return;
    let frame: number | undefined;
    function reveal(top: number, height: number) {
      setInset(height);
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const list = scroll?.current;
        if (!list || !input?.isFocused()) return;
        input.measureInWindow((_x, y, _w, h) => {
          if (y + h + 16 <= top) return;
          // The responder measures from its own content origin, below the header and search field.
          list.getNativeScrollRef()?.measureInWindow((_left, listTop) => {
            if (input.isFocused()) list.getScrollResponder()?.scrollResponderScrollNativeHandleToKeyboard(input, listTop + 32, true);
          });
        });
      });
    }
    const shown = Keyboard.addListener('keyboardDidShow', e => reveal(e.endCoordinates.screenY, e.endCoordinates.height));
    const hidden = Keyboard.addListener('keyboardDidHide', () => setInset(0));
    const current = Keyboard.metrics();
    if (current) reveal(current.screenY, current.height);
    return () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      shown.remove();
      hidden.remove();
      setInset(0);
    };
  }, [input, active, scroll]);
  return { stepInset, onStepFocus };
}

export function useTaskControls({ active, rows, scroll, retain, trash = false, inPlanner, onPlanned }: Options) {
  const { stepInset, onStepFocus } = useStepKeyboard(scroll, active);
  const plan = useContext(PlanContext);
  const routines = useContext(RoutineContext);
  const tr = useTranslation();
  const { bottom } = taskAddButtonPosition(useSafeAreaInsets().bottom);
  const [selected, select] = useState<ReadonlySet<string>>();
  const [dialog, setDialog] = useState<TaskActionRequest | null>(null);
  const [notice, setNotice] = useState<{ text: string; undo: TaskUndo | { before: string[]; after: string[] } }>();
  const [working, setWorking] = useState(false);
  const generation = workspaceGeneration;
  const lock = useRef(false);
  const toggles = useRef(new Map<string, PendingToggle>());
  const latest = useRef(0);
  const visit = useRef(0);
  const chosen = useMemo(() => selected ? rows.filter(t => selected.has(t.id)) : [], [rows, selected]);
  useEffect(() => {
    if (!selected || dialog || working || selected.size === chosen.length) return;
    select(chosen.length ? new Set(chosen.map(t => t.id)) : undefined);
  }, [selected, chosen, dialog, working]);

  useEffect(() => {
    if (!notice || working) return;
    const timer = setTimeout(() => setNotice(undefined), 5000);
    return () => clearTimeout(timer);
  }, [notice, working]);
  // Switching away and back starts a new visit, even if the old write is still pending.
  useLayoutEffect(() => {
    const nextVisit = visit.current + 1;
    setDialog(null); select(undefined); setNotice(undefined);
    return () => { visit.current = nextVisit; };
  }, [active, generation]);
  const cancel = useCallback(() => {
    if (!lock.current) select(undefined);
  }, []);
  const canHandleBack = useTaskBack(active && !!selected && !dialog, cancel);

  function open(request: TaskActionRequest, source: Pick<View, 'measureInWindow'> | null) {
    if (!active || lock.current || dialog) return;
    const current = visit.current;
    Keyboard.dismiss();
    if (!source) return setDialog(request);
    source.measureInWindow((x, y, w, h) => {
      if (generation === workspaceGeneration && current === visit.current) {
        setDialog({ ...request, origin: { x: x + w / 2, y: y + h / 2 } });
      }
    });
  }

  function start(task: Task) {
    if (lock.current) return;
    Keyboard.dismiss();
    setNotice(undefined);
    select(new Set([task.id]));
  }

  function pick(items: Task[]) {
    if (lock.current) return;
    select(previous => {
      if (!previous) return previous;
      const next = new Set(previous);
      const remove = items.every(item => previous.has(item.id));
      for (const t of items) {
        if (remove) next.delete(t.id);
        else next.add(t.id);
      }
      return next.size ? next : undefined;
    });
  }

  function saveToggle(task: Task, subtasks?: Task['subtasks']) {
    // Ordinary checkmarks can be applied immediately. A repeating task may reload
    // the whole store, so wait for earlier writes on both sides of that refresh.
    const repeat = task.repeat !== 'none';
    const waits = Array.from(toggles.current.values())
      .filter(job => repeat || job.repeat).map(job => job.saved);
    const current = visit.current;
    const saved = (async () => {
      if (waits.length) await Promise.allSettled(waits);
      if (generation !== workspaceGeneration) return;
      if (!task.completed && current === visit.current) retain?.(task.id);
      return runTaskOperation({ kind: 'toggle', tasks: [task], subtasks });
    })();
    toggles.current.set(task.id, { repeat, saved });
    return saved;
  }

  async function run(action: Operation | TaskUndo) {
    if (!active || generation !== workspaceGeneration) return;
    if ('epoch' in action && action.epoch !== generation) return;
    const tap = !selected && action.kind === 'toggle' && 'tasks' in action && action.tasks.length === 1
      ? action.tasks[0] : undefined;
    if (lock.current && (!tap || !toggles.current.size || toggles.current.has(tap.id))) return;
    const current = visit.current;
    const order = ++latest.current;
    lock.current = true;
    setWorking(true);
    setNotice(undefined);
    try {
      const undoing = 'rows' in action;
      const count = undoing ? action.rows.length : action.tasks.length;
      const result = await (tap ? saveToggle(tap, 'subtasks' in action ? action.subtasks : undefined) : runTaskOperation(action));
      if (!result || generation !== workspaceGeneration || current !== visit.current) return;
      const n = result.rows.length;
      const failed = count - n;
      if (result.notices?.length) showToast(result.notices.join(' · '), failed ? 'warning' : 'info');
      if (failed && (count > 1 || !result.notices?.length)) showToast(tr('{0} 项未成功，请重试', failed), 'warning');
      if (selected && !undoing) {
        const saved = new Set(result.rows.map(row => row.before.id));
        select(failed ? new Set(action.tasks.filter(t => !saved.has(t.id)).map(t => t.id)) : undefined);
      }
      if (n && !undoing && order === latest.current) {
        const text = action.kind === 'remove' ? tr('已将 {0} 项移至回收站', n)
          : action.kind === 'plan' ? tr('已改期 {0} 项', n)
          : action.tasks[0].completed ? tr('已取消完成 {0} 项', n) : tr('已完成 {0} 项', n);
        setNotice({ text, undo: result });
      }
    } catch {
      if (generation === workspaceGeneration && current === visit.current) showToast(tr('操作失败'), 'error');
    } finally {
      if (tap) toggles.current.delete(tap.id);
      if (!toggles.current.size) {
        lock.current = false;
        setWorking(false);
      }
    }
  }

  async function runTrash(kind: 'restore' | 'purge', items: Task[]) {
    if (!active || !trash || !items.length || lock.current || generation !== workspaceGeneration) return;
    const current = visit.current;
    lock.current = true;
    setWorking(true);
    try {
      const saved = new Set(await runTrashOperation(kind, items));
      if (generation !== workspaceGeneration || current !== visit.current) return;
      const failed = items.filter(t => !saved.has(t.id));
      if (selected) select(failed.length ? new Set(failed.map(t => t.id)) : undefined);
      if (failed.length) showToast(tr('{0} 项未成功，请重试', failed.length), 'warning');
      else showToast(kind === 'purge' ? tr('已永久删除 {0} 项', saved.size)
        : saved.size === 1 ? tr('已恢复至原清单') : tr('已恢复 {0} 项', saved.size), 'success');
    } catch {
      if (generation === workspaceGeneration && current === visit.current) showToast(tr('操作失败'), 'error');
    } finally {
      lock.current = false;
      setWorking(false);
    }
  }

  function toggle(task: Task) {
    if (selected) return pick([task]);
    if (trash) return void runTrash('restore', [task]);
    void run({ kind: 'toggle', tasks: [task] });
  }
  function action(result: TaskActionResult) {
    if (generation !== workspaceGeneration) return;
    switch (result.kind) {
      case 'dailyPlan': {
        const { task, add } = result;
        if (!plan || task.deleted || task.completed || plan.ids.includes(task.id) === add) break;
        const before = plan.ids;
        const after = add ? [...before, task.id] : before.filter(id => id !== task.id);
        if (!plan.save(after)) break;
        setNotice({ text: tr(add ? '已加入今日计划' : '已移出今日计划'), undo: { before, after } });
        if (add) onPlanned?.(task.id);
        break;
      }
      case 'batch': start(result.task); break;
      case 'steps': case 'copy': routines?.open({ kind: result.kind, task: result.task }); break;
      case 'toggle': toggle(result.task); break;
      case 'focus': openTaskFocus(result.task.id); break;
      case 'purge': void runTrash('purge', result.tasks); break;
      case 'plan': case 'remove': void run(result); break;
    }
  }
  async function changeSteps(task: Task, subtasks: Task['subtasks']) {
    if (!active || lock.current || selected || generation !== workspaceGeneration) return;
    const store = useWorkspaceStore.getState();
    if (store.tasks.find(t => t.id === task.id) !== task || task.deleted) return;
    const completed = subtasks.length > 0 && subtasks.every(s => s.completed);
    if (completed !== task.completed) {
      await run({ kind: 'toggle', tasks: [task], subtasks });
      return;
    }
    lock.current = true;
    setNotice(undefined);
    try {
      if (!await store.updateTask(task.id, { subtasks }) && generation === workspaceGeneration)
        showToast(tr('任务未保存'), 'error');
    } finally {
      lock.current = false;
    }
  }
  const pending = chosen.filter(t => !t.completed);
  const mixed = pending.length > 0 && pending.length < chosen.length;
  function menuFor(task: Task, reorder?: () => void) {
    if (!active || inPlanner || (selected && !selected.has(task.id))) return;
    const targets = selected ? chosen : [task];
    const items: GlassItem[] = [];
    if (trash) {
      items.push({ id: 'restore', title: tr('恢复'), icon: 'undo' });
    } else if (selected) {
      items.push({ id: 'toggle', title: mixed ? tr('完成 {0}', pending.length)
        : tr(pending.length ? '完成' : '取消完成'), icon: pending.length ? 'check' : 'undo' });
      if (pending.length) items.push({ id: 'plan', title: mixed ? tr('改期 {0}', pending.length) : tr('改期'), icon: 'clock' });
    } else if (reorder) {
      items.push({ id: 'sort', title: tr('排序'), icon: 'sort' });
    }
    items.push(selected ? { id: 'exit', title: tr('退出多选'), icon: 'grid' }
      : { id: 'batch', title: tr('多选'), icon: 'grid' });
    items.push({ id: trash ? 'purge' : 'remove', title: tr(trash ? '永久删除' : '删除'), icon: 'trash', destructive: true });
    function onAction(id: string, origin?: TaskActionRequest['origin']) {
      if (lock.current || dialog || generation !== workspaceGeneration || !items.some(item => item.id === id)) return;
      switch (id) {
        case 'exit': return cancel();
        case 'batch': return start(task);
        case 'sort': return reorder?.();
        case 'toggle': return void run({ kind: 'toggle', tasks: pending.length ? pending : targets });
        case 'plan': return open({ kind: 'plan', tasks: pending, origin }, null);
        case 'restore': return void runTrash('restore', targets);
        case 'purge': case 'remove': return open({ kind: id, tasks: targets, origin }, null);
      }
    }
    return { items, onAction };
  }

  function card(task: Task, reorder?: () => void) {
    return {
      onStepFocus,
      onSteps: !trash && !inPlanner && !selected ? (steps: Task['subtasks']) => changeSteps(task, steps) : undefined,
      selected: selected?.has(task.id),
      menu: menuFor(task, reorder),
      onPress: (_: string, source: View | null) => {
        if (selected) pick([task]);
        else if (!trash) open({ kind: 'detail', task, inPlanner }, source);
      },
      onToggleComplete: () => toggle(task),
    };
  }

  const swipeBack = canHandleBack && !working ? cancel : undefined;
  const selectAll = trash && selected && <SelectAll checked={chosen.length === rows.length}
    disabled={working || !rows.length} onPress={() => pick(rows)} />;
  function undoNotice() {
    if (!notice) return;
    const { undo } = notice;
    if ('epoch' in undo) return void run(undo);
    if (plan?.ids === undo.after) plan.save(undo.before);
    setNotice(undefined);
  }
  const overlay = active && <>
    {notice && !selected && !working && ('epoch' in notice.undo || notice.undo.after === plan?.ids) &&
      <View style={[styles.notice, { bottom: bottom + 2 }, inPlanner && { right: 16, bottom: 24 }]}>
      <Text style={{ flex: 1, color: '#fff' }} accessibilityLiveRegion="polite">{notice.text}</Text>
      <Pressable accessibilityRole="button" hitSlop={10} onPress={undoNotice}>
        <Text style={{ fontWeight: '600', color: '#A9CAFF' }}>{tr('撤销')}</Text>
      </Pressable>
    </View>}
    <TaskActionDialog request={dialog} onClose={() => setDialog(null)} onAction={action} />
  </>;
  return { card, stepInset, selected, start, pick, selectAll, overlay, open, swipeBack, blocked: !!selected || !!dialog || working };
}

const styles = StyleSheet.create({
  notice: { position: 'absolute', left: 16, right: 108, zIndex: 40, minHeight: 50, paddingHorizontal: 13, gap: 8,
    backgroundColor: '#233045', borderRadius: 15, flexDirection: 'row', alignItems: 'center' },
});
