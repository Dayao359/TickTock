import { useEffect, useImperativeHandle, useRef, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { AnchoredMenu, type MenuAnchor } from '@/shared/components/ui/AnchoredMenu';
import { usePlanMotion } from './usePlanMotion';
import Ionicons from '@expo/vector-icons/Ionicons';
import { randomUUID } from 'expo-crypto';
import { workspaceGeneration } from '@/features/local/context';
import { ActionRow } from '@/shared/components/ui/ActionRow';
import { MotionModal } from '@/shared/components/ui/MotionWindow';
import { showToast } from '@/shared/components/ui/Toast';
import { useTranslation } from '@/shared/i18n';
import { getTodayStr } from '@/shared/lib/taskUtils';
import { useWorkspaceStore } from '@/state/workspace/useWorkspaceStore';
import { useUIStore } from '@/state/ui/useUIStore';
import { taskStorage } from '../useDailyPlan';
import { due, fromTask, newInstance, readTemplates, RoutineContext, type Routine, type RoutinePage } from '../routines';

type Props = { owner: string; today: string; children: ReactNode; reveal: (id: string) => void };

// Remounted on account/profile and date changes. A receipt belongs to the template,
// never to the task, so trash, permanent deletion and edits cannot trigger a refill.
export default function RoutineHost({ owner, today, children, reveal }: Props) {
  const tr = useTranslation();
  const ready = useWorkspaceStore(s => s.hydrated);
  const [items, setItems] = useState<Routine[]>();
  const [page, setPage] = useState<RoutinePage>();
  const [busy, setBusy] = useState(false);
  const current = useRef<Routine[]>([]);
  const alive = useRef(false);
  const lock = useRef(false);
  const generation = workspaceGeneration;
  const key = 'tasks.routines.v1.' + owner;
  const valid = () => alive.current && generation === workspaceGeneration && today === getTodayStr();

  function save(list: Routine[]) {
    taskStorage().setItem(key, JSON.stringify(list));
    current.current = list;
    if (valid()) setItems(list);
  }
  function upsert(item: Routine) {
    const list = current.current;
    save(list.some(t => t.id === item.id) ? list.map(t => t.id === item.id ? item : t) : [...list, item]);
  }
  async function create(item: Routine, automatic: boolean) {
    if (!valid() || (automatic && !due(item, today))) return;
    const store = useWorkspaceStore.getState();
    const group = store.groups.some(g => g.id === item.groupId) ? item.groupId : null;
    // Reserve before crossing the async boundary (including rapid remounts).
    const reserved = { ...item, lastDay: today, lastTask: undefined };
    if (automatic) upsert(reserved);
    const task = await store.addTask(item.title, group, newInstance(item, today, randomUUID()));
    if (!valid()) return;
    if (!task) {
      if (automatic) upsert(item);
      throw Error('create');
    }
    if (automatic) upsert({ ...reserved, lastTask: task.id });
    return task;
  }
  useEffect(() => {
    alive.current = true;
    let cancelled = false;
    async function load() {
      if (!ready || !owner) return;
      try {
        const list = readTemplates(await taskStorage().getItem(key));
        if (cancelled || !valid()) return;
        current.current = list;
        setItems(list);
        setBusy(true);
        lock.current = true;
        for (const item of list) {
          if (cancelled || !valid()) return;
          if (due(item, today)) {
            try { await create(item, true); }
            catch { if (valid()) showToast(tr('例程创建失败，请在模板中重试'), 'error'); }
          }
        }
      } catch {
        if (valid()) showToast(tr('无法读取任务模板'), 'error');
      } finally {
        if (!cancelled) { lock.current = false; setBusy(false); }
      }
    }
    void load();
    return () => { alive.current = false; cancelled = true; };
    // The parent keys this host by workspace generation and local day.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, key, today, generation]);

  async function commit(item: Routine, action: 'save' | 'create' | 'delete' | 'start', dismiss: () => void) {
    if (lock.current || !valid()) return;
    lock.current = true;
    setBusy(true);
    try {
      const previous = current.current.find(t => t.id === item.id);
      if (action === 'delete') {
        save(current.current.filter(t => t.id !== item.id));
        setPage({ kind: 'library' });
      } else if (action === 'save') {
        // Switching an existing template to daily starts tomorrow. Copies of
        // existing tasks also start tomorrow, avoiding a duplicate today.
        const startNow = item.daily && (!previous || previous.suggestDaily) && page?.kind !== 'copy';
        upsert(item.daily && !startNow && !previous?.daily
          ? { ...item, lastDay: today, lastTask: undefined } : item);
        if (startNow) {
          const task = await create(item, true);
          if (valid() && task) { dismiss(); reveal(task.id); }
        } else {
          setPage({ kind: 'library' });
          showToast(tr('模板已保存'));
        }
      } else {
        if (item.daily && !due(item, today)) {
          const existing = useWorkspaceStore.getState().tasks.find(t => t.id === item.lastTask && !t.deleted);
          dismiss();
          if (existing) reveal(existing.id);
          else showToast(tr('今天已生成'));
          return;
        }
        const task = await create(action === 'start' ? { ...item, daily: true, suggestDaily: false } : item, action === 'start');
        if (valid() && task) { dismiss(); reveal(task.id); }
      }
    } catch {
      if (valid()) {
        dismiss();
        showToast(tr('操作失败，请重试'), 'error');
      }
    } finally {
      lock.current = false;
      if (valid()) setBusy(false);
    }
  }
  return <RoutineContext.Provider value={items ? { items, open: setPage } : null}>
    {children}
    {items && page && <RoutineWindow {...{ items, page, busy, commit }}
      navigate={setPage} close={() => setPage(undefined)} />}
  </RoutineContext.Provider>;
}

type DialogProps = {
  items: Routine[]; page: RoutinePage; busy: boolean;
  navigate: (page: RoutinePage) => void; close: () => void;
  commit: (item: Routine, action: 'save' | 'create' | 'delete' | 'start', dismiss: () => void) => void;
};

type Removal = { item: Routine; origin: { x: number; y: number } };

function DeleteTemplate({ removal, cancelRef, onFinish }: {
  removal: Removal; cancelRef: React.RefObject<(() => void) | null>; onFinish: (confirmed: boolean) => void;
}) {
  const tr = useTranslation();
  const dark = useUIStore(s => s.isDark);
  const confirmed = useRef(false);
  const { begin, dismiss, motion } = usePlanMotion(removal.origin, () => onFinish(confirmed.current));
  useImperativeHandle(cancelRef, () => dismiss, [dismiss]);
  return <Animated.View onLayout={begin} style={[styles.panel, { backgroundColor: dark ? '#1B2028' : '#FFFFFF' }, motion]}>
    <ScrollView style={{ flexGrow: 0 }} showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ paddingHorizontal: 22, paddingTop: 14, paddingBottom: 22 }}>
      <View style={styles.row}>
        <View style={[styles.symbol, { backgroundColor: dark ? '#49242A' : '#FCECEE' }]}>
          <Ionicons name="trash-outline" size={19} color={dark ? '#FF929D' : '#C52F3E'} />
        </View>
        <Text accessibilityRole="header" style={{ color: dark ? '#F3F4F6' : '#18212F', fontSize: 19, fontWeight: '700', flex: 1 }}>{tr('删除模板？')}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={tr('关闭')} onPress={dismiss} hitSlop={10}>
          <Ionicons name="close" color={dark ? '#B6C1CF' : '#526175'} size={22} />
        </Pressable>
      </View>
      <Text style={{ color: dark ? '#B6C1CF' : '#526175', fontSize: 14, lineHeight: 22, marginVertical: 12 }}>
        {tr('删除「{0}」后，已生成的任务保持不变。', removal.item.title)}
      </Text>
      <ActionRow dark={dark} danger primary={{ label: tr('删除'), onPress: () => { confirmed.current = true; dismiss(); } }}
        secondary={{ label: tr('取消'), onPress: dismiss }} />
    </ScrollView>
  </Animated.View>;
}

function RoutineWindow(props: DialogProps) {
  const origin = useRef(props.page.kind === 'library' ? props.page.origin : undefined);
  const { begin, dismiss, motion, backdrop, insets } = usePlanMotion(origin.current, props.close);
  const dark = useUIStore(s => s.isDark);
  const [saving, setSaving] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const finish = () => { setLeaving(true); dismiss(); };
  const [removal, setRemoval] = useState<Removal>();
  const cancelRef = useRef<(() => void) | null>(null);
  const close = () => {
    if (removal) cancelRef.current?.();
    else if (!props.busy && !saving) finish();
  };
  return <MotionModal transparent visible animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={close}>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.backdrop}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#05080D' }, backdrop]} />
      <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={close} />
      <View pointerEvents="box-none" style={{ width: '100%', flexShrink: 1, alignItems: 'center',
        paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 }}>
        {removal && <DeleteTemplate removal={removal} cancelRef={cancelRef} onFinish={confirmed => {
          if (confirmed) props.commit(removal.item, 'delete', finish);
          setRemoval(undefined);
        }} />}
        <Animated.View onLayout={begin} pointerEvents={leaving || removal ? 'none' : 'auto'}
          style={[styles.panel, { backgroundColor: dark ? '#1B2028' : '#FFFFFF' }, motion, removal && { display: 'none' }]}>
          <RoutineDialog key={props.page.kind} {...props} close={finish} requestDelete={setRemoval} saving={saving} setSaving={setSaving} />
        </Animated.View>
      </View>
    </KeyboardAvoidingView>
  </MotionModal>;
}

function RoutineDialog({ items, page, busy, navigate, close, commit: submit, requestDelete, saving, setSaving }: DialogProps & {
  requestDelete: (removal: Removal) => void; saving: boolean; setSaving: (value: boolean) => void;
}) {
  const commit = (item: Routine, action: Parameters<DialogProps['commit']>[1]) => submit(item, action, close);
  const dark = useUIStore(s => s.isDark);
  const tr = useTranslation();
  const ink = dark ? '#F3F4F6' : '#18212F', muted = dark ? '#B6C1CF' : '#526175';
  const blue = dark ? '#93B4FF' : '#2563EB', red = dark ? '#FF929D' : '#C52F3E';
  const borderBottomColor = dark ? '#364154' : '#E3E8EF';
  const field = { color: ink, backgroundColor: dark ? '#11161D' : '#F5F7FA', borderColor: borderBottomColor };
  const [draft, setDraft] = useState<Routine>(() => page.kind === 'edit' ? { ...page.item, daily: page.item.daily || !!page.item.suggestDaily }
    : page.kind === 'copy' || page.kind === 'steps' ? fromTask(page.task, randomUUID())
    : { id: '', title: '', steps: [], daily: false, groupId: null });
  const [menu, setMenu] = useState<{ item: Routine; anchor: MenuAnchor }>();
  const [error, setError] = useState('');
  const [step, setStep] = useState('');
  const scroll = useRef<ScrollView>(null);
  const inputs = useRef<(TextInput | null)[]>([]);
  const fields = draft.steps.length ? draft.steps : [''];
  const isExisting = items.some(t => t.id === draft.id);
  const closeSafe = () => { if (!busy && !saving) close(); };
  const title = page.kind === 'library' ? tr('任务模板') : page.kind === 'steps' ? tr('添加步骤')
    : page.kind === 'copy' ? tr('保存为模板') : isExisting ? tr('编辑模板') : tr('新建模板');
  const note = (text: string) => <Text style={{ color: muted, fontSize: 13, lineHeight: 20, marginVertical: 6 }}>{text}</Text>;
  async function append() {
    if (page.kind !== 'steps' || !step.trim() || saving) return;
    const store = useWorkspaceStore.getState();
    const task = store.tasks.find(t => t.id === page.task.id && !t.deleted);
    if (!task || task.completed) { close(); return; }
    setSaving(true);
    const ok = await store.updateTask(task.id, {
      subtasks: [...task.subtasks, { title: step.trim(), id: randomUUID(), completed: false }],
    });
    setSaving(false);
    if (ok) close();
    else setError(tr('操作失败，请重试'));
  }
  function save() {
    const name = draft.title.trim();
    const steps = draft.steps.map(s => s.trim()).filter(Boolean);
    if (!name) return setError(tr('请填写模板名称'));
    if (items.some(t => t.title === name && t.id !== draft.id)) return setError(tr('已有同名模板，请换个名称'));
    if (!steps.length) return setError(tr('请至少添加一个步骤'));
    commit({ ...draft, title: name, steps, suggestDaily: false }, 'save');
  }
  function addField(index: number) {
    const steps = [...fields];
    steps.splice(index + 1, 0, '');
    setDraft({ ...draft, steps });
    requestAnimationFrame(() => {
      inputs.current[index + 1]?.focus();
      if (index === fields.length - 1) scroll.current?.scrollToEnd();
    });
  }
  const edit = (item: Routine) => navigate({ kind: 'edit', item });
  const generated = menu?.item.daily && !due(menu.item, getTodayStr());
  const createLabel = generated ? tr('查看今日任务') : menu?.item.suggestDaily ? tr('开启每日例程') : tr('创建任务');
  return <>
        <View style={[styles.row, { paddingHorizontal: 22, paddingTop: 14, paddingBottom: 6 }]}>
          <View style={[styles.symbol, { backgroundColor: dark ? '#253656' : '#E8F0FF' }]}>
            <Ionicons name="copy-outline" color={blue} size={19} />
          </View>
          <Text accessibilityRole="header" style={{ color: ink, fontSize: 19, fontWeight: '700', flex: 1 }}>{title}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={tr('关闭')} onPress={closeSafe} hitSlop={10}>
            <Ionicons name="close" color={muted} size={22} />
          </Pressable>
        </View>
        <ScrollView ref={scroll} style={{ flexGrow: 0 }} showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 22, paddingBottom: 22 }}>
          {page.kind === 'library' ? <>
            {items.map(item => {
              const status = item.daily ? tr('每天自动') : item.suggestDaily ? tr('每日例程') : tr('按需创建');
              return <View key={item.id} style={[styles.row, { borderBottomColor, borderBottomWidth: StyleSheet.hairlineWidth }]}>
                <Pressable accessibilityRole="button" accessibilityLabel={tr('编辑模板') + ' ' + item.title} disabled={busy}
                  style={{ flex: 1, gap: 4, paddingVertical: 12 }}
                  android_ripple={{ color: dark ? '#374151' : '#EEF2F7' }}
                  onPress={() => edit(item)}>
                  <Text style={{ color: ink, fontSize: 15, fontWeight: '500' }}>{item.title}</Text>
                  <Text style={{ color: muted, fontSize: 12 }}>{status} · {tr('{0} 个步骤', item.steps.length)}</Text>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel={tr('更多操作') + ' ' + item.title} disabled={busy}
                  style={styles.more} onPress={e => e.currentTarget.measureInWindow((x, y, width, height) => {
                    setMenu({ item, anchor: { right: x + width - 6, top: y, bottom: y + height } });
                  })}>
                  <Ionicons name="ellipsis-horizontal" color={muted} size={20} />
                </Pressable>
              </View>;
            })}
            <ActionRow style={{ marginTop: 16 }} dark={dark} primary={{ label: tr('新建模板'), disabled: busy,
              onPress: () => edit({ id: randomUUID(), title: '', groupId: null, daily: false, steps: [''] }) }}
              secondary={{ label: tr('完成'), onPress: closeSafe }} />
          </> : page.kind === 'steps' ? <>
            {note(page.task.title)}
            <TextInput autoFocus value={step} onChangeText={setStep} maxLength={200} placeholder={tr('步骤名称')}
              placeholderTextColor={muted} onSubmitEditing={append} style={[styles.field, field]} />
            <ActionRow style={{ marginTop: 14 }} dark={dark} primary={{ label: tr('添加'), onPress: append, disabled: !step.trim() || saving }}
              secondary={{ label: tr('取消'), onPress: closeSafe }} />
          </> : <>
            <TextInput style={[styles.field, field]} accessibilityLabel={tr('模板名称')} value={draft.title} maxLength={200}
              onChangeText={title => setDraft({ ...draft, title })} placeholder={tr('模板名称')} placeholderTextColor={muted} />
            <View style={[styles.row, { marginTop: 8 }]}>
              {[false, true].map(daily => <Pressable key={String(daily)} accessibilityRole="radio" accessibilityState={{ checked: draft.daily === daily }}
                onPress={() => setDraft({ ...draft, daily })} style={[styles.row, { flex: 1, minHeight: 44, gap: 6, justifyContent: 'center' }]}>
                <Ionicons name={daily === draft.daily ? 'radio-button-on' : 'radio-button-off'} size={18} color={daily === draft.daily ? blue : muted} />
                <Text style={{ color: ink, flexShrink: 1 }}>{tr(daily ? '每天自动' : '按需创建')}</Text>
              </Pressable>)}
            </View>
            {fields.map((value, i) => <View key={i} style={[styles.row, { borderBottomColor, borderBottomWidth: StyleSheet.hairlineWidth }]}>
              <Text style={{ color: muted, fontSize: 12 }}>{i + 1}</Text>
              <TextInput ref={node => { inputs.current[i] = node; }} style={{ flex: 1, minHeight: 44, color: ink }}
                value={value} maxLength={200} placeholder={tr('步骤名称')} placeholderTextColor={muted}
                onChangeText={s => setDraft({ ...draft, steps: fields.map((v, j) => j === i ? s : v) })} />
              <View style={{ flexDirection: 'row' }}>
                <Pressable accessibilityRole="button" style={styles.stepButton} accessibilityLabel={tr('添加步骤') + ' ' + (i + 1)}
                  onPress={() => addField(i)}>
                  <Ionicons name="add-circle-outline" color={blue} size={19} />
                </Pressable>
                <Pressable accessibilityRole="button" style={styles.stepButton} accessibilityLabel={tr('删除步骤') + ' ' + (i + 1)}
                  onPress={() => setDraft({ ...draft, steps: fields.length === 1 ? [''] : fields.filter((_, j) => j !== i) })}>
                  <Ionicons name="remove-circle-outline" color={muted} size={19} />
                </Pressable>
              </View>
            </View>)}
            <ActionRow dark={dark} style={{ marginTop: 16 }} primary={{ label: tr('保存模板'), onPress: save, disabled: busy }}
              secondary={{ label: tr('取消'), onPress: () => isExisting || page.kind === 'edit' ? navigate({ kind: 'library' }) : close() }} />
          </>}
          {!!error && <Text accessibilityRole="alert" style={{ color: red, marginTop: 8 }}>{error}</Text>}
        </ScrollView>
        {menu && <AnchoredMenu centerOnTrigger anchor={menu.anchor} count={2} preferredWidth={156} onClose={() => setMenu(undefined)}>
          {height => [false, true].map(deleting => <Pressable key={String(deleting)} accessibilityRole="button"
            style={[styles.row, { height, paddingHorizontal: 16, gap: 12 }]}
            className={dark ? 'active:bg-gray-700' : 'active:bg-gray-100'}
            onPress={() => {
              setMenu(undefined);
              if (deleting) requestDelete({ item: menu.item, origin: { x: menu.anchor.right - 16, y: (menu.anchor.top + menu.anchor.bottom) / 2 } });
              else commit(menu.item, menu.item.suggestDaily || menu.item.daily ? 'start' : 'create');
            }}>
            <Ionicons name={deleting ? 'trash-outline' : generated ? 'today-outline' : 'add-circle-outline'} size={20} color={deleting ? red : ink} />
            <Text style={{ fontSize: 16, color: deleting ? red : ink }}>{deleting ? tr('删除') : createLabel}</Text>
          </Pressable>)}
        </AnchoredMenu>}
  </>;
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 24 },
  more: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -10 },
  stepButton: { width: 36, height: 44, alignItems: 'center', justifyContent: 'center' },
  panel: { width: '100%', maxWidth: 360, flexShrink: 1, borderRadius: 24, overflow: 'hidden', elevation: 12 },
  row: { flexDirection: 'row', gap: 9, alignItems: 'center', minHeight: 44 },
  field: { paddingHorizontal: 13, minHeight: 46, borderWidth: 1, borderRadius: 12, fontSize: 16, marginTop: 8 },
  symbol: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
});
