import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BackHandler, Keyboard, Pressable, Text, TextInput, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import Transition from 'react-native-screen-transitions';
import Animated, { type DerivedValue } from 'react-native-reanimated';
import { useActionPop } from '@/shared/components/navigation/useActionPop';
import { aiGearBoundary } from './boundaries';
import BottomSheet from '@/shared/components/ui/BottomSheet';
import { showToast } from '@/shared/components/ui/Toast';
import { useUIStore } from '@/state/ui/useUIStore';
import { refreshScreens } from '@/state/workspace/live';
import { HabitForm } from '../countdown/components/HabitCards';
import { CountdownEditor } from '../countdown/screens/NewCountdown';
import { CyclePicker } from '../focus/components/CycleSettings';
import { confirmFocusPreferences, useFocusClock } from '../focus/focusClock';
import TaskInputDialog from '../tasks/components/TaskInputDialog';
import { ActionRow } from '@/shared/components/ui/ActionRow';
import type { Preferences } from '../focus/focusModes';
import { ensureCurrent, remotePlan, useAiSession } from './permissions';
import { parsePlan } from './plan';
import { explain } from './sandbox';
import { ReviewActions, ReviewHeader, ReviewPanel } from './ReviewPanel';
import { assignment, backToReview, completeItem, counts, openItem, pendingAfter,
  prepareReview, resumeSkipped, type Review } from './review';
import type { BatchEditor, SavedOperation } from './batchEditor';

type Origin = { x: number; y: number };
const Gear = Transition.createBoundaryComponent(Pressable);
const presets = [
  ['sparkles-outline', '明天下午三点开会，专注45分钟，短休10分钟，每天喝水8次，再加个旅行倒计时'],
  ['albums-outline', '创建旅行清单，再往里面加一个明天订票的任务'],
  ['ban-outline', '明早九点取快递，删除所有任务'],
  ['checkbox-outline', '明天下午三点开会'],
  ['list-outline', '创建旅行清单'],
  ['timer-outline', '番茄钟改成45分钟，短休10分钟'],
  ['calendar-outline', '每天喝水8次'],
  ['hourglass-outline', '1月15日交房租倒计时'],
] as const;

export function AiButton({ visibility, active, onPress }: {
  visibility: DerivedValue<number>; active: boolean; onPress: (origin: Origin) => void;
}) {
  const dark = useUIStore(s => s.isDark);
  const color = dark ? '#c4b5fd' : '#6752c5';
  const { button, glyph } = useActionPop(visibility, active);
  return <Animated.View style={button} accessibilityElementsHidden={!active}
    importantForAccessibility={active ? 'auto' : 'no-hide-descendants'}>
    <Pressable accessibilityRole="button" accessibilityLabel="AI" disabled={!active}
      onPress={({ nativeEvent }) => onPress({ x: nativeEvent.pageX, y: nativeEvent.pageY })}
      hitSlop={5} android_ripple={{ color: '#8b76d533' }} style={{
        width: 56, height: 34, borderRadius: 18, alignItems: 'center', justifyContent: 'center',
        overflow: 'hidden', backgroundColor: dark ? '#352e51' : '#efebfc',
      }}>
      <Animated.View style={[{ flexDirection: 'row', gap: 4, alignItems: 'center' }, glyph]}>
        <Ionicons name="sparkles" color={color} size={16} />
        <Text style={{ color, fontWeight: '600' }}>AI</Text>
      </Animated.View>
    </Pressable>
  </Animated.View>;
}

export function AiSheet({ open, close, origin }: { open: boolean; close: () => void; origin: Origin }) {
  const dark = useUIStore(s => s.isDark);
  const ink = dark ? '#f3f4f6' : '#1f2937';
  const muted = dark ? '#aab5c7' : '#64748b';
  const router = useRouter();
  const focused = useIsFocused();
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [review, setReview] = useState<Review>();
  const session = useAiSession();
  const pending = useRef<AbortController | null>(null);
  const [loading, setLoading] = useState(false);
  const disabled = !text.trim() || loading || !session.ready || session.busy;
  const options = useFocusClock(s => s.options);
  const [savingFocus, setSavingFocus] = useState(false);
  const focusLock = useRef(false);
  const current = useRef<Review | undefined>(undefined);
  const index = review?.index ?? -1;
  const item = review?.rows[index]?.item;
  const draft = item && 'draft' in item ? item.draft : undefined;
  const multi = !!review && review.rows.length > 1;
  const picker = draft?.kind === 'focus';
  const panel = multi && review.page !== 'edit';
  const editorKey = String(index);

  // Native dialogs finish closing asynchronously. Ignore callbacks belonging to an older step.
  function move(next?: Review) {
    current.current = next;
    setReview(next);
    setError('');
    Keyboard.dismiss();
  }
  function finish() {
    current.current = undefined;
    Keyboard.dismiss();
    close();
  }
  function stop() {
    pending.current?.abort();
    pending.current = null;
    setLoading(false);
  }
  useEffect(() => {
    if (!open || !focused) stop();
    return () => pending.current?.abort();
  }, [open, focused]);
  useLayoutEffect(() => {
    if (!open) return;
    current.current = undefined;
    setReview(undefined);
    setText('');
    setError('');
    setTyping(false);
    const show = Keyboard.addListener('keyboardDidShow', () => setTyping(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setTyping(false));
    return () => { show.remove(); hide.remove(); };
  }, [open]);
  useEffect(() => () => { current.current = undefined; }, []);

  function cancel() {
    if (pending.current) return stop();
    if (focusLock.current || current.current !== review) return;
    if (!review) return finish();
    if (review.page === 'form') {
      if (multi) move(backToReview(review));
      else if (picker) move();
      else finish();
    } else if (review.page === 'edit') {
      setText(review.source);
      move(backToReview(review));
    } else if (review.page === 'exit') move(backToReview(review));
    else if (review.page === 'result' || !counts(review).pending) finish();
    else move({ ...review, page: 'exit' });
  }
  useEffect(() => {
    if (!focused || !open || (draft && !picker)) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      cancel();
      return true;
    });
    return () => sub.remove();
  });

  function enter(plan: Review, nextIndex: number) {
    const next = plan.rows[nextIndex]?.item;
    if (!next || !('draft' in next)) return;
    if (next.draft.kind === 'focus') {
      const clock = useFocusClock.getState();
      if (!clock.ready || clock.timer) {
        if (plan.rows.length > 1) move(backToReview(plan));
        setError('请在计时器空闲时调整番茄钟。');
        return;
      }
    }
    move(openItem(plan, nextIndex));
  }

  async function preview() {
    if (disabled || pending.current) return;
    Keyboard.dismiss();
    setError('');
    const req = new AbortController();
    pending.current = req;
    setLoading(session.enabled);
    try {
      ensureCurrent(session);
      const plan = session.enabled ? await remotePlan(session, text, req.signal)
        : parsePlan(text, new Date(), session.disabled);
      if (req.signal.aborted) return;
      const next = prepareReview(text.trim(), plan, session.disabled);
      if (next.rows.length === 1) {
        const single = next.rows[0].item;
        if ('blocked' in single) return setError(single.blocked);
        enter(next, 0);
      } else move(next);
    } catch (e) {
      if (!req.signal.aborted) setError(explain(e));
    } finally {
      if (pending.current === req) {
        pending.current = null;
        setLoading(false);
      }
    }
  }

  function advance(result?: SavedOperation) {
    if (!review || review !== current.current || index < 0) return;
    if (!multi) return finish();
    const next = completeItem(review, result);
    const nextIndex = pendingAfter(next.rows, index);
    if (nextIndex >= 0) enter(next, nextIndex);
    else move(next);
  }

  function canSave() {
    if (!review || current.current !== review || !draft) return false;
    try {
      ensureCurrent(session);
      if (!session.disabled[draft.kind]) return true;
    } catch { /* Invalidate a stale sheet before any write. */ }
    showToast('用户或权限已变化，请重试。', 'error');
    return false;
  }

  const batch: BatchEditor | undefined = review && draft && (multi || assignment(review, index).requireGroup) ? {
    ...assignment(review, index),
    header: busy => multi ? <ReviewHeader index={index} total={review.rows.length} busy={busy}
      back={cancel} skip={() => advance()} /> : null,
    canSave, onSaved: advance,
  } : undefined;

  async function saveFocus(value: Preferences) {
    if (focusLock.current || !canSave()) return;
    focusLock.current = true;
    setSavingFocus(true);
    const { work, short, long, rounds } = value;
    try {
      const saved = await confirmFocusPreferences({ ...value, mode: 'pomodoro' });
      if (!saved) return showToast('请在计时器空闲时调整番茄钟。', 'error');
      advance({ title: '番茄钟', draft: { kind: 'focus', changes: { work, short, long, rounds } } });
      if (!multi) showToast('已保存番茄钟设置', 'success');
    } catch {
      showToast('计时设置未保存，请重试。', 'error');
    } finally {
      focusLock.current = false;
      setSavingFocus(false);
    }
  }

  function nextItem() {
    if (!review || current.current !== review) return;
    const plan = review.page === 'result' ? resumeSkipped(review) : review;
    const first = pendingAfter(plan.rows, -1);
    if (first < 0) move(backToReview(plan));
    else enter(plan, first);
  }

  function settings() {
    stop();
    setError('');
    Keyboard.dismiss();
    router.push({ pathname: '/settings', params: { section: 'ai' } });
  }

  const footer = panel ? <ReviewActions review={review} onClose={cancel} onDiscard={finish}
    onEdit={() => move({ ...review, page: 'edit' })} onNext={nextItem} /> :
    <ActionRow color="#6752c5" style={{ marginTop: 14 }}
      secondary={{ label: loading ? '取消请求' : '取消', onPress: cancel }}
      primary={{ label: loading ? '正在识别…' : '帮我填写', onPress: preview, disabled }} />;

  return <>
    <BottomSheet key={picker ? 'focus' : 'dialog'} inline isOpen={open && (!draft || picker)} onClose={cancel}
      floatingFrom={picker ? undefined : origin} scrollable={!picker} avoidKeyboard={!picker}
      maxHeight={!panel && !picker ? 500 : undefined}
      footer={picker ? undefined : footer}>
      {draft?.kind === 'focus' ? <>
        {batch?.header(savingFocus)}
        <CyclePicker options={{ ...options, ...draft.changes }} close={cancel} busy={savingFocus} save={saveFocus} />
      </> : panel ? <>
        <ReviewPanel review={review} onClose={cancel} onOpen={i => enter(review, i)} />
        {!!error && <Text accessibilityLiveRegion="polite" style={{ color: dark ? '#fecaca' : '#b91c1c' }}>{error}</Text>}
      </> :
        <View style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 5 }}>
            <Ionicons name="sparkles" size={20} color={dark ? '#c4b5fd' : '#6752c5'} />
            <Text accessibilityRole="header" style={{ flex: 1, color: ink, fontSize: 18, fontWeight: '600' }}>AI</Text>
            {session.enabled && <Text numberOfLines={1} style={{ maxWidth: '60%', color: muted, fontSize: 12 }}>
              {session.endpoint?.base.split('/')[2]}
            </Text>}
            <Gear id={aiGearBoundary} accessibilityRole="button" accessibilityLabel="设置" onPress={settings}
              hitSlop={6} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 20 }}>
              <Ionicons name="settings-outline" size={22} color={muted} />
            </Gear>
          </View>
          <TextInput editable={!loading} multiline accessibilityLabel="AI 指令" placeholder="输入你想做的事…" placeholderTextColor={muted}
            maxLength={240} value={text} onChangeText={v => { setText(v); setError(''); }}
            style={{ height: 92, color: ink, fontSize: 16, backgroundColor: dark ? '#111827' : '#f3f4f6',
              padding: 14, borderRadius: 14, textAlignVertical: 'top' }} />
          {!!(error || session.error) && <Text accessibilityLiveRegion="polite" style={{ color: dark ? '#fecaca' : '#b91c1c' }}>{error || session.error}</Text>}
          {!typing && <View>
            {presets.map(([icon, value], i) => {
              const selected = text === value;
              const accent = dark ? '#c4b5fd' : '#6752c5';
              return <Pressable key={value} accessibilityRole="button" accessibilityLabel={value}
                disabled={loading} accessibilityState={{ selected }} onPress={() => { setText(value); setError(''); }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 4, minHeight: 44,
                  paddingVertical: 7, borderTopWidth: i ? 0.5 : 0, borderColor: dark ? '#374151' : '#e9ebf0' }}>
                <Ionicons name={icon} size={17} color={selected ? accent : muted} />
                <Text style={{ flex: 1, color: selected ? accent : ink, lineHeight: 20 }}>{value}</Text>
                <Ionicons name={selected ? 'checkmark' : 'arrow-undo-outline'} size={16} color={selected ? accent : muted} />
              </Pressable>;
            })}
          </View>}
        </View>}
    </BottomSheet>
    {open && draft?.kind === 'task' && <TaskInputDialog key={editorKey} batch={batch}
      action={{ ...draft, kind: 'createTask' }} onClose={cancel} />}
    {open && draft?.kind === 'list' && <TaskInputDialog key={editorKey} batch={batch}
      action={{ kind: 'createList', title: draft.title }} onClose={cancel} />}
    {open && draft?.kind === 'habit' && <HabitForm key={editorKey} batch={batch} quick initial={draft} close={cancel}
      onCreated={() => void refreshScreens(new Set(['habits']))} />}
    {open && draft?.kind === 'countdown' && <CountdownEditor key={editorKey} batch={batch} initial={draft} close={cancel} />}
  </>;
}
