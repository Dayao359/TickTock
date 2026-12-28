import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { workspaceGeneration } from '@/features/local/context';
import { openTaskFocus } from '@/features/focus/taskFocus';
import type { Task } from '@/shared/types';
import { useTranslation } from '@/shared/i18n';
import { useUIStore } from '@/state/ui/useUIStore';
import { showToast } from '@/shared/components/ui/Toast';
import { runTaskOperation, type TaskUndo, type Operation } from '../taskOperations';
import { runTrashOperation } from '../trashOperations';
import { taskAddButtonPosition } from '../taskLayout';
import TaskActionDialog, { type TaskActionRequest, type TaskActionResult } from './TaskActionDialog';
import { useTaskBack } from './taskBack';

type Options = {
  active: boolean;
  rows: Task[];
  trash?: boolean;
  retain?: (id: string) => void;
};

type PendingToggle = { repeat: boolean; saved: Promise<TaskUndo | undefined> };

export function useTaskControls({ active, rows, retain, trash = false }: Options) {
  const tr = useTranslation();
  const dark = useUIStore(s => s.isDark);
  const { bottom } = taskAddButtonPosition(useSafeAreaInsets().bottom);
  const [selected, select] = useState<ReadonlySet<string>>();
  const [dialog, setDialog] = useState<TaskActionRequest | null>(null);
  const [notice, setNotice] = useState<{ text: string; undo: TaskUndo }>();
  const [working, setWorking] = useState(false);
  const generation = workspaceGeneration;
  const lock = useRef(false);
  const toggles = useRef(new Map<string, PendingToggle>());
  const latest = useRef(0);
  const visit = useRef(0);
  const chosen = useMemo(() => selected ? rows.filter(t => selected.has(t.id)) : [], [rows, selected]);
  const pending = chosen.filter(t => !t.completed);
  const mixed = !!pending.length && pending.length < chosen.length;
  // Opening "多选" explicitly starts empty. Only drop the selection if its rows disappeared.
  useEffect(() => {
    if (!selected?.size || dialog || working || selected.size === chosen.length) return;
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

  function start(task?: Task) {
    if (lock.current) return;
    Keyboard.dismiss();
    setNotice(undefined);
    select(new Set(task ? [task.id] : []));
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

  function saveToggle(task: Task) {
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
      return runTaskOperation({ kind: 'toggle', tasks: [task] });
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
      const result = await (tap ? saveToggle(tap) : runTaskOperation(action));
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
      case 'batch': start(result.task); break;
      case 'toggle': toggle(result.task); break;
      case 'focus': openTaskFocus(result.task.id); break;
      case 'purge': void runTrash('purge', result.tasks); break;
      case 'plan': case 'remove': void run(result); break;
    }
  }
  function card(task: Task) {
    return {
      selected: selected?.has(task.id),
      onLongPress: selected ? undefined : start,
      onPress: (_: string, source: View | null) => {
        if (selected) pick([task]);
        else if (!trash) open({ kind: 'detail', task }, source);
      },
      onToggleComplete: () => toggle(task),
    };
  }

  const blue = dark ? '#8FB6FF' : '#2765DB';
  function tool(label: string, icon: keyof typeof Ionicons.glyphMap, enabled: boolean,
    press: (source: Pick<View, 'measureInWindow'>) => void, destructive = false, accessibilityLabel = label) {
    const color = destructive ? (dark ? '#FF929D' : '#C6424A') : blue;
    return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} disabled={!enabled || working}
      onPress={e => press(e.currentTarget)}
      style={[styles.button, trash && styles.trashButton, trash && destructive && styles.purgeButton,
        { backgroundColor: dark ? '#1F2937' : '#fff', borderColor: dark ? '#364154' : '#E3E8EF',
        opacity: !enabled || working ? 0.45 : 1 }]}>
      <Ionicons name={icon} size={trash ? 16 : 17} color={color} />
      <Text style={{ color, fontWeight: '500', flexShrink: 1, textAlign: 'center' }}>{label}</Text>
    </Pressable>;
  }

  const swipeBack = canHandleBack && !working ? cancel : undefined;
  const allChosen = !!rows.length && chosen.length === rows.length;
  const toolbar = selected && <View style={styles.toolbar} onAccessibilityEscape={cancel}>
    <View style={styles.buttons}>
      {!trash && !selected.size && <Pressable accessibilityRole="button" accessibilityLabel={tr('退出多选')}
        style={styles.exit} disabled={working} onPress={cancel}>
        <Ionicons name="close" size={20} color={blue} />
      </Pressable>}
      {trash ? <>
        {tool(tr('取消'), 'close', true, cancel, false, tr('退出多选'))}
        {tool(tr('全选'), allChosen ? 'checkbox' : 'square-outline', !!rows.length,
          () => pick(rows), false, tr(allChosen ? '取消全选' : '全选'))}
        {tool(tr('恢复'), 'arrow-undo-outline', !!chosen.length, () => void runTrash('restore', chosen), false, tr('恢复任务'))}
        {tool(tr('永久删除'), 'trash-outline', !!chosen.length, source => open({ kind: 'purge', tasks: chosen }, source), true)}
      </> : <>
        {tool(mixed ? tr('完成 {0}', pending.length) : tr(chosen.length && !pending.length ? '取消完成' : '完成'),
          'checkmark-circle-outline', !!chosen.length, () => void run({ kind: 'toggle', tasks: pending.length ? pending : chosen }))}
        {tool(mixed ? tr('改期 {0}', pending.length) : tr('改期'), 'calendar-outline', !!pending.length,
          source => open({ kind: 'plan', tasks: pending }, source))}
        {tool(tr('删除'), 'trash-outline', !!chosen.length, source => open({ kind: 'remove', tasks: chosen }, source), true)}
      </>}
    </View>
  </View>;
  const overlay = active && <>
    {notice && !selected && !working && <View style={[styles.notice, { bottom: bottom + 2 }]}>
      <Text style={{ flex: 1, color: '#fff' }} accessibilityLiveRegion="polite">{notice.text}</Text>
      <Pressable accessibilityRole="button" hitSlop={10} onPress={() => void run(notice.undo)}>
        <Text style={{ fontWeight: '600', color: '#A9CAFF' }}>{tr('撤销')}</Text>
      </Pressable>
    </View>}
    <TaskActionDialog request={dialog} onClose={() => setDialog(null)} onAction={action} />
  </>;
  return { card, selected, start, pick, toolbar, overlay, open, swipeBack, blocked: !!selected || !!dialog || working };
}

const styles = StyleSheet.create({
  toolbar: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 1 },
  exit: { width: 40, justifyContent: 'center', alignItems: 'center' },
  buttons: { flexDirection: 'row', gap: 8 },
  button: { flex: 1, minHeight: 44, flexDirection: 'row', justifyContent: 'center', alignItems: 'center',
    gap: 5, borderWidth: 1, borderRadius: 14 },
  trashButton: { gap: 3 },
  purgeButton: { flex: 1.4 },
  notice: { position: 'absolute', left: 16, right: 108, zIndex: 40, minHeight: 50, paddingHorizontal: 13, gap: 8,
    backgroundColor: '#233045', borderRadius: 15, flexDirection: 'row', alignItems: 'center' },
});
