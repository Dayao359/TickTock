import { t as tr, useTranslation } from '@/shared/i18n';
import { showDialog } from '@/shared/components/ui/AppDialog';
import EdgeScrollView from '@/shared/components/ui/EdgeScrollView';
import { useScrollMemory } from '@/shared/lib/workspaceResume';
import { localProfileId } from '@/features/local/context';
import { onWorkspaceRefresh } from '@/state/workspace/live';
import { getErrorMessage } from '@/shared/api/client';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import Transition from 'react-native-screen-transitions';
import { pageThemes } from '@/shared/components/navigation/pageThemes';
import { taskAddButtonPosition } from '@/features/tasks/taskLayout';
import { ActionCard } from '@/shared/components/ui/ActionCard';
import { tabSwipeThreshold } from '@/shared/components/navigation/SwipeableTabPager';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AppState,
  ActivityIndicator,
  Keyboard,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { showToast } from '@/shared/components/ui/Toast';
import {
  habitBoundary,
  habitColors,
  habitIcons,
  habitsApi,
  requestId,
  suggestions,
  type HabitCard,
  type HabitGoal,
} from '../habits';

import { EditorPage, QuickTimerDialog, useColors, type TimerOrigin } from './TimerEditor';
import { ActionRow } from '@/shared/components/ui/ActionRow';
import type { BatchEditor, SavedOperation } from '@/features/ai/batchEditor';

function Pill({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[s.chip, { backgroundColor: selected ? c.accent : c.field }]}
    >
      <Text style={{ color: selected ? c.paper : c.text, fontWeight: selected ? '600' : '400' }}>
        {label}
      </Text>
    </Pressable>
  );
}

function Action({
  label,
  onPress,
  secondary,
  disabled,
}: {
  label: string;
  onPress: () => void;
  secondary?: boolean;
  disabled?: boolean;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      accessibilityState={{ disabled: !!disabled }}
      onPress={onPress}
      style={[
        s.action,
        { backgroundColor: secondary ? c.field : c.accent, opacity: disabled ? 0.48 : 1 },
      ]}
    >
      <Text style={{ color: secondary ? c.text : c.paper, fontSize: 16, fontWeight: '600' }}>
        {label}
      </Text>
    </Pressable>
  );
}

function Badge({ card }: { card: Pick<HabitGoal, 'color' | 'icon'> }) {
  return (
    <View style={[s.badge, { backgroundColor: card.color }]}>
      <Ionicons name={card.icon} size={24} color="#fff" />
    </View>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  const c = useColors();
  return (
    <View style={{ gap: 7 }}>
      <Text style={[s.label, { color: c.text }]}>{label}</Text>
      {children}
    </View>
  );
}

function WeeklyProgress({ card }: { card: HabitCard }) {
  const c = useColors();
  const tr = useTranslation();
  const week = card.week ?? [];
  const checked = week.filter(day => day.checked).length;
  const weekdays = ['一', '二', '三', '四', '五', '六', '日'];
  return <View style={{ gap: 8 }}>
    <Text style={{ color: c.text, fontWeight: '600' }}>{tr("本周 {0}/{1} 天", checked, card.targetCount)}</Text>
    <View style={{ flexDirection: 'row' }}>
      {week.map(({ day, checked: marked }, index) => <View key={day}
        accessible accessibilityLabel={tr("{0}，{1}", day, marked ? tr("已打卡") : tr("未打卡"))}
        style={{ flex: 1, alignItems: 'center', gap: 4 }}>
        <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: c.muted }}>{tr(weekdays[index])}</Text>
        <View style={{ width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center',
          backgroundColor: marked ? '#187052' : c.field, borderColor: day === card.today ? c.accent : 'transparent', borderWidth: 2 }}>
          {marked && <Ionicons name="checkmark" size={13} color="#fff" />}
        </View>
      </View>)}
    </View>
    {card.targetDays > 0 && <Text style={{ color: c.muted }}>
      {tr("已达标 {0}/{1} 周", card.qualifiedWeeks ?? 0, card.targetDays)}
      {card.completedAt && !card.claimedAt && card.reward ? ' · ' + tr("可领取奖励") : ''}
    </Text>}
  </View>;
}

export function HabitForm({
  card,
  initial,
  batch,
  close,
  changed,
  quick,
  source,
  onCreated,
}: {
  card?: HabitCard;
  initial?: { name: string; count: number; days?: number; weekly: boolean };
  batch?: BatchEditor;
  close: () => void;
  changed?: (next: HabitCard) => void;
  quick?: boolean;
  source?: TimerOrigin;
  onCreated?: () => void;
}) {
  const tr = useTranslation();
  const c = useColors();
  const [name, setName] = useState(card?.name ?? initial?.name ?? '');
  const [icon, setIcon] = useState<HabitGoal['icon']>(card?.icon ?? 'leaf-outline');
  const [color, setColor] = useState<string>(card?.color ?? habitColors[0][0]);
  const [countMode, setCountMode] = useState<HabitGoal['countMode']>(card?.countMode ?? (initial?.weekly ? 'weekly' : 'daily'));
  const [dayMode, setDayMode] = useState<HabitGoal['dayMode']>(card?.dayMode ?? 'streak');
  const [count, setCount] = useState(String(card?.countMode === 'weekly' || initial?.weekly ? 1 : card?.targetCount ?? initial?.count ?? 1));
  const [days, setDays] = useState(String(card?.countMode === 'weekly' ? 7 : card?.targetDays ?? initial?.days ?? 7));
  const [weeklyDays, setWeeklyDays] = useState(card?.countMode === 'weekly' ? card.targetCount : initial?.weekly ? initial.count : 3);
  const [weeks, setWeeks] = useState(card?.countMode === 'weekly' && card.targetDays ? String(card.targetDays) : '');
  const weekly = countMode === 'weekly';
  const { width, fontScale } = useWindowDimensions();
  const narrow = width / fontScale < 280;
  const [reward, setReward] = useState(card?.reward ?? '');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const result = useRef<SavedOperation | null>(null);
  const lock = useRef(false);
  const [id] = useState(requestId);
  const [error, setError] = useState('');
  const input = [s.input, { backgroundColor: c.field, color: c.text }];
  const validAmount = (v: string) => /^[1-9]\d{0,3}$/.test(v);
  const valid = !!name.trim() && (weekly ? !weeks || validAmount(weeks) : [count, days].every(validAmount));

  async function claim() {
    if (!card?.completedAt || card.claimedAt || lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      const result = await habitsApi.claim(card.id);
      changed?.(result.data);
      showToast(card.reward ? tr("奖励已领取") : tr("已确认完成"), 'success');
    } catch {
      setError(tr("操作失败，请重试"));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function save() {
    if (!valid || saved || lock.current || (batch && !batch.canSave())) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      const goal = {
        name: name.trim(),
        icon,
        color,
        countMode,
        dayMode: weekly ? 'cumulative' as const : dayMode,
        targetCount: weekly ? weeklyDays : Number(count),
        targetDays: weekly ? Number(weeks) : Number(days),
        reward: weekly && !weeks ? '' : reward.trim(),
      };
      if (card) await habitsApi.update(card.id, goal);
      else await habitsApi.create(goal, id);
      if (batch) result.current = { title: goal.name, draft: { kind: 'habit', name: goal.name,
        count: goal.targetCount, weekly, days: weekly ? undefined : goal.targetDays } };
      Keyboard.dismiss();
      if (quick) setSaved(true);
      else close();
      if (!card) onCreated?.();
    } catch {
      setError(card ? tr("保存失败，请重试") : tr("创建失败，请重试"));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const detailed = (
    <>
      <Field label={tr("从建议开始")}>
        <View style={s.wrap}>
          {suggestions.map((p) => (
            <Pill
              key={p.name}
              label={tr(p.name)}
              selected={name === tr(p.name)}
              onPress={() => {
                setName(tr(p.name));
                setIcon(p.icon);
                setColor(p.color);
                setCount(String(p.targetCount));
                setDays(String(p.targetDays));
                setCountMode(p.countMode);
                setDayMode(p.dayMode);
                setReward(tr(p.reward));
              }}
            />
          ))}
        </View>
      </Field>
      <Field label={tr("卡片名称")}>
        <TextInput
          accessibilityLabel={tr("卡片名称")}
          placeholder={tr("例如：晚饭后散步")}
          placeholderTextColor={c.muted}
          style={input}
          maxLength={80}
          value={name}
          onChangeText={setName}
        />
      </Field>
      <Field label={tr("次数规则")}>
        <View style={s.wrap}>
          <Pill
            label={tr("每天几次")}
            selected={countMode === 'daily'}
            onPress={() => setCountMode('daily')}
          />
          <Pill
            label={tr("目标总次数")}
            selected={countMode === 'total'}
            onPress={() => setCountMode('total')}
          />
          <Pill label={tr("每周目标")} selected={weekly} onPress={() => setCountMode('weekly')} />
        </View>
      </Field>
      {weekly ? <>
        <Field label={tr("每周任选")}>
          <View style={[s.row, { justifyContent: 'flex-start' }]}>
            <Pressable accessibilityRole="button" accessibilityLabel={tr("减少目标天数")} disabled={weeklyDays <= 1}
              style={[s.step, { backgroundColor: c.field, opacity: weeklyDays <= 1 ? 0.45 : 1 }]}
              onPress={() => setWeeklyDays(n => Math.max(1, n - 1))}><Text style={{ color: c.accent, fontSize: 22 }}>−</Text></Pressable>
            <Text accessibilityLiveRegion="polite" style={[s.name, { color: c.text }]}>{tr("{0} 天", weeklyDays)}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={tr("增加目标天数")} disabled={weeklyDays >= 7}
              style={[s.step, { backgroundColor: c.field, opacity: weeklyDays >= 7 ? 0.45 : 1 }]}
              onPress={() => setWeeklyDays(n => Math.min(7, n + 1))}><Text style={{ color: c.accent, fontSize: 22 }}>＋</Text></Pressable>
          </View>
          <Text style={{ color: c.muted }}>{tr("每周一重新计数，同一天打卡多次只算一天。")}</Text>
        </Field>
        <Field label={tr("目标周数（选填）")}>
          <TextInput accessibilityLabel={tr("目标周数（选填）")} placeholder={tr("留空可持续记录")}
            placeholderTextColor={c.muted} style={input} keyboardType="number-pad" maxLength={4} value={weeks} onChangeText={setWeeks} />
        </Field>
        {card?.countMode === 'weekly' && card.targetCount === weeklyDays && card.targetDays === Number(weeks) && <WeeklyProgress card={card} />}
      </> : <>
      <Field label={tr("天数规则")}>
        <View style={s.wrap}>
          <Pill
            label={tr("连续打卡")}
            selected={dayMode === 'streak'}
            onPress={() => setDayMode('streak')}
          />
          <Pill
            label={tr("累计打卡")}
            selected={dayMode === 'cumulative'}
            onPress={() => setDayMode('cumulative')}
          />
        </View>
      </Field>
      <View style={s.row}>
        <View style={s.fill}>
          <Field label={countMode === 'daily' ? tr("每日次数") : tr("总次数")}>
            <TextInput
              accessibilityLabel={tr("目标次数")}
              keyboardType="number-pad"
              selectTextOnFocus
              maxLength={4}
              style={input}
              value={count}
              onChangeText={setCount}
            />
          </Field>
        </View>
        <View style={s.fill}>
          <Field label={tr("坚持天数")}>
            <TextInput
              accessibilityLabel={tr("坚持天数")}
              keyboardType="number-pad"
              selectTextOnFocus
              maxLength={4}
              style={input}
              value={days}
              onChangeText={setDays}
            />
          </Field>
        </View>
      </View>
      </>}
      {(!weekly || !!weeks) && <Field label={tr("达标奖励")}>
        <TextInput
          accessibilityLabel={tr("达标奖励")}
          placeholder={tr("例如：看一场电影（选填）")}
          placeholderTextColor={c.muted}
          style={input}
          maxLength={180}
          value={reward}
          onChangeText={setReward}
        />
      </Field>}
      <Field label={tr("卡片颜色")}>
        <View style={s.wrap}>
          {habitColors.map(([value, label]) => (
            <Pressable
              key={value}
              accessibilityRole="button"
              accessibilityLabel={tr(label)}
              accessibilityState={{ selected: color === value }}
              style={[s.swatch, { backgroundColor: value }]}
              onPress={() => setColor(value)}
            >
              {color === value && <Ionicons name="checkmark" size={20} color="#fff" />}
            </Pressable>
          ))}
        </View>
      </Field>
      <Field label={tr("图标")}>
        <View style={s.wrap}>
          {habitIcons.map(([value, label]) => (
            <Pressable
              key={value}
              accessibilityRole="button"
              accessibilityLabel={tr('{0}图标', tr(label))}
              accessibilityState={{ selected: icon === value }}
              onPress={() => setIcon(value)}
              style={[s.swatch, { backgroundColor: icon === value ? color : c.field }]}
            >
              <Ionicons name={value} size={20} color={icon === value ? '#fff' : c.muted} />
            </Pressable>
          ))}
        </View>
      </Field>
      {!!error && (
        <Text accessibilityLiveRegion="polite" style={{ color: c.text }}>
          {error}
        </Text>
      )}
      {card?.completedAt && (
        <Action
          secondary
          disabled={busy || !!card.claimedAt}
          label={card.claimedAt ? tr("已确认完成") : card.reward ? tr("领取奖励") : tr("确认完成")}
          onPress={claim}
        />
      )}
      {card && (
        <Field label={tr("打卡记录")}>
          {card.history.length ? (
            card.history.map((day) => (
              <View key={day.day} style={s.spread}>
                <Text style={{ color: c.muted }}>{day.day}</Text>
                <Text style={{ color: c.text }}>{day.count} {tr("次")}</Text>
              </View>
            ))
          ) : (
            <Text style={{ color: c.muted }}>{tr("还没有打卡记录")}</Text>
          )}
        </Field>
      )}
      <Action
        label={busy ? tr("保存中…") : card ? tr("保存修改") : tr("创建卡片")}
        disabled={!valid || busy}
        onPress={save}
      />
    </>
  );
  if (!quick) return detailed;

  return <QuickTimerDialog title={tr("新建打卡卡片")} header={batch?.header(busy || saved)}
    close={() => batch && result.current ? batch.onSaved(result.current) : close()} busy={busy || saved} source={source} saved={saved}
    editor={back => <EditorPage title={tr("新建打卡卡片")} onClose={back}>{detailed}</EditorPage>}>
    {expand => <>
      <Field label={tr("打卡名称")}>
        <TextInput accessibilityLabel={tr("打卡名称")} placeholder={tr("打卡名称")} placeholderTextColor={c.muted}
          maxLength={60} style={input} value={name} onChangeText={setName} />
      </Field>
      {weekly ? <Text style={{ color: c.muted }}>{tr("每周任选 {0} 天", weeklyDays)}</Text> :
      <View style={narrow ? s.stacked : s.row}>
        <View style={narrow ? undefined : s.fill}><Field label={tr("次数规则")}>
          <Pressable accessibilityRole="button" accessibilityLabel={`${tr("次数规则")} ${tr(countMode === 'daily' ? '每天' : '目标总次数')}`}
            onPress={() => setCountMode(value => value === 'daily' ? 'total' : 'daily')}
            style={[input, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}>
            <Text style={{ color: c.text, flexShrink: 1 }}>{tr(countMode === 'daily' ? '每天' : '目标总次数')}</Text>
            <Ionicons name="swap-horizontal" size={16} color={c.muted} />
          </Pressable>
        </Field></View>
        <View style={narrow ? undefined : s.fill}><Field label={tr("目标次数")}>
          <TextInput accessibilityLabel={tr("目标次数")} keyboardType="number-pad" selectTextOnFocus
            maxLength={4} style={input} value={count} onChangeText={setCount} />
        </Field></View>
      </View>}
      {!weekly && <Text style={{ color: c.muted }}>{tr("{0} {1} 天", tr(dayMode === 'streak' ? '连续' : '累计'), days)}</Text>}
      {!!error && <Text accessibilityLiveRegion="polite" style={{ color: '#D34E42' }}>{error}</Text>}
      <ActionRow color="#137641" secondary={{ label: tr("更多设置"), disabled: busy || saved, onPress: expand }}
        primary={{ label: busy ? tr("保存中…") : tr("创建卡片"), disabled: !valid || busy || saved, onPress: save }} />
    </>}
  </QuickTimerDialog>;
}

function goalText(card: HabitCard) {
  if (card.countMode === 'weekly') return tr("每周任选 {0} 天", card.targetCount);
  return tr("{0} {1} 次 · {2} {3} 天", card.countMode === 'daily' ? tr("每天") : tr("共"), card.targetCount, card.dayMode === 'streak' ? tr("连续") : tr("累计"), card.targetDays);
}

export function HabitEditorScreen() {
  const tr = useTranslation();
  const { habitId } = useLocalSearchParams<{ habitId: string }>();
  const router = useRouter();
  const close = () => (router.canGoBack() ? router.back() : router.replace('/countdown'));
  const [card, setCard] = useState<HabitCard>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (habitId === 'new') return;
    let version = 0;
    setFailed(false);
    const read = async (silent = false) => {
      const request = ++version;
      try {
        const { data } = await habitsApi.get(habitId, silent);
        if (request === version) setCard(data);
      } catch {
        if (request === version) setFailed(true);
      }
    };
    void read();
    const unsubscribe = onWorkspaceRefresh(['habits'], () => read(true));
    return () => { version++; unsubscribe(); };
  }, [habitId, attempt]);
  const editing = habitId !== 'new';
  return (
    <EditorPage title={editing ? tr("打卡详情") : tr("新建打卡卡片")} onClose={close}>
      {editing && card?.id !== habitId ? (
        failed ? (
          <Action label={tr("重新加载详情")} onPress={() => setAttempt((n) => n + 1)} />
        ) : (
          <ActivityIndicator color={pageThemes.countdown.color} />
        )
      ) : (
        <HabitForm
          changed={setCard}
          key={habitId}
          card={editing ? card : undefined}
          close={close}
        />
      )}
    </EditorPage>
  );
}

export default function HabitCards({ creating, closeCreate, edgeColor }: {
  creating?: TimerOrigin; closeCreate: () => void; edgeColor: string;
}) {
  const tr = useTranslation();
  const memory = useScrollMemory('habits');
  const c = useColors();
  const inset = useSafeAreaInsets();
  const router = useRouter();
  const [detailId, setDetailId] = useState<string>();
  useEffect(() => {
    if (!detailId) return;
    // Measure the card after its menu has closed.
    const frame = requestAnimationFrame(() => {
      router.push({ pathname: '/(workspace)/habit/[habitId]', params: { habitId: detailId } });
      setDetailId(undefined);
    });
    return () => cancelAnimationFrame(frame);
  }, [detailId, router]);
  const [cards, setCards] = useState<HabitCard[]>([]);
  const [refreshing, setRefreshing] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const version = useRef(0);
  const nextVersion = useCallback(() => ++version.current, []);
  const pending = useRef(new Map<string, string>());
  const load = useCallback(async (silent = false) => {
    if (lock.current) return;
    const v = nextVersion();
    if (!silent) setRefreshing(true);
    try {
      const { data } = await habitsApi.list(silent);
      if (!Array.isArray(data)) throw new Error('Invalid habit list');
      if (version.current === v) {
        setCards(data);
        setError('');
      }
    } catch (cause) {
      if (!silent && version.current === v) setError(getErrorMessage(cause) ?? tr("打卡卡片加载失败"));
    } finally {
      if (version.current === v) setRefreshing(false);
    }
  }, [tr, nextVersion]);
  useFocusEffect(
    useCallback(() => {
      void load();
      const unsubscribe = onWorkspaceRefresh(['habits'], () => load(true));
      const sub = localProfileId && AppState.addEventListener('change', (state) => {
        if (state === 'active') void load();
      });
      return () => {
        nextVersion();
        unsubscribe();
        if (sub) sub.remove();
      };
    }, [load, nextVersion]),
  );
  useEffect(() => {
    const zones = new Map(
      cards.filter((item) => !item.completedAt).map((item) => [item.timeZone, item.today]),
    );
    if (!zones.size) return;
    const clocks = Array.from(zones, ([timeZone, today]) => ({
      calendar: new Intl.DateTimeFormat('sv-SE', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }),
      today,
    }));
    const timer = setInterval(() => {
      if (
        AppState.currentState === 'active' &&
        clocks.some(({ calendar, today }) => calendar.format(new Date()) !== today)
      )
        void load();
    }, 60000);
    return () => clearInterval(timer);
  }, [cards, load]);
  const replace = (next: HabitCard) => {
    nextVersion();
    setRefreshing(false);
    setError('');
    setCards((prev) =>
      prev.some((item) => item.id === next.id)
        ? prev.map((item) => (item.id === next.id ? next : item))
        : [next, ...prev],
    );
  };
  async function record(card: HabitCard) {
    if (lock.current) { showToast(tr("正在处理，请稍候"), 'info'); return; }
    if (card.completedAt) { showToast(tr("打卡目标已完成"), 'info'); return; }
    lock.current = true;
    setBusy(true);
    try {
      const key = pending.current.get(card.id) ?? requestId();
      pending.current.set(card.id, key);
      const next = (await habitsApi.check(card.id, key)).data;
      pending.current.delete(card.id);
      replace(next);
      const unchanged = next.totalCount === card.totalCount && next.lastEntryId === card.lastEntryId;
      showToast(
        next.completedAt
          ? next.reward && !next.claimedAt
            ? tr("目标已达成，进入详情领取奖励")
            : tr("打卡目标已完成")
          : unchanged && next.countMode === 'daily' && next.todayCount >= next.targetCount
            ? tr("今日打卡次数已达标")
          : unchanged
            ? tr("今天已记入打卡")
            : tr("打卡成功"),
        'success',
      );
    } catch (cause) {
      showToast(getErrorMessage(cause) ?? tr("操作失败，请重试"), 'error');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function changeCard(item: HabitCard, remove: boolean) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    nextVersion();
    try {
      if (remove) {
        await habitsApi.remove(item.id);
        setCards((all) => all.filter((row) => row.id !== item.id));
      } else if (item.lastEntryId) {
        replace((await habitsApi.undo(item.id, item.lastEntryId)).data);
      }
      pending.current.delete(item.id);
      showToast(remove ? tr("已删除卡片") : tr("已撤销最近一次打卡"), 'success');
    } catch (cause) {
      showToast(getErrorMessage(cause) ?? tr("操作失败，请重试"), 'error');
    } finally {
      lock.current = false;
      setBusy(false);
      setRefreshing(false);
      void load();
    }
  }
  return (
    <View style={s.fill}>
      <EdgeScrollView edgeColor={edgeColor} {...memory} showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          padding: 16,
          paddingBottom: taskAddButtonPosition(inset.bottom).bottom + 64,
          gap: 10,
        }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
      >
        {!!error && (
          <View style={{ alignItems: 'center', paddingVertical: 18 }}>
            <Text accessibilityLiveRegion="polite" style={{ color: c.muted }}>
              {refreshing ? tr("正在重新加载…") : error}
            </Text>
            <Pressable
              accessibilityRole="button"
              disabled={refreshing}
              onPress={() => void load()}
              style={{ padding: 14 }}
            >
              <Text style={{ color: c.accent, fontWeight: '600' }}>
                {refreshing ? tr("加载中") : tr("重新加载")}
              </Text>
            </Pressable>
          </View>
        )}
        {!cards.length && !refreshing && !error && (
          <View style={s.empty}>
            <Ionicons name="calendar-outline" size={38} color={c.accent} />
            <Text style={[s.heading, { color: c.text }]}>{tr("还没有打卡卡片")}</Text>
          </View>
        )}
        {cards.map((item) => (
          <ActionCard key={item.id} label={item.name} tapMaxDistance={tabSwipeThreshold} onPress={() => void record(item)} items={[
            { id: 'detail', title: tr("详情"), icon: 'list', disabled: busy },
            { id: 'undo', title: tr("撤销打卡"), icon: 'undo', disabled: busy || !item.lastEntryId },
            { id: 'delete', title: tr("删除卡片"), icon: 'trash', destructive: true, disabled: busy },
          ]} onAction={(action) => {
            if (action === 'detail') setDetailId(item.id);
            if (action === 'undo') void changeCard(item, false);
            if (action === 'delete') showDialog(tr("删除卡片"), tr("删除「{0}」及全部打卡记录？", item.name), [
              { text: tr("取消"), style: 'cancel' },
              { text: tr("删除"), style: 'destructive', onPress: () => void changeCard(item, true) },
            ]);
          }}>
            <Transition.Boundary id={habitBoundary(item.id)} style={[s.card, { backgroundColor: c.paper, borderColor: c.line }]}>
              <View style={s.row}>
                <Badge card={item} />
                <View style={s.fill}>
                  <Text style={[s.name, { color: c.text }]}>{item.name}</Text>
                  <Text style={{ color: c.muted }}>{goalText(item)}</Text>
                </View>
              </View>
              {item.countMode === 'weekly' ? <WeeklyProgress card={item} /> : <>
              <View style={[s.track, { backgroundColor: c.field }]}>
                <View
                  style={{
                    height: 5,
                    borderRadius: 4,
                    backgroundColor: item.color,
                    width: `${100 * Math.min(1, item.days / item.targetDays, item.countMode === 'total' ? item.totalCount / item.targetCount : 1)}%`,
                  }}
                />
              </View>
              <View style={s.spread}>
                <Text style={{ color: c.muted }}>
                  {item.days}/{item.targetDays} {tr("天")}
                </Text>
                <Text style={{ color: c.accent }}>
                  {item.claimedAt && item.completedAt
                    ? tr("已完成")
                    : item.completedAt
                      ? item.reward
                        ? tr("可领取奖励")
                        : tr("目标已完成")
                      : item.countMode === 'daily'
                        ? tr("今日 {0}/{1} 次", item.todayCount, item.targetCount)
                        : tr("累计 {0}/{1} 次", item.totalCount, item.targetCount)}
                </Text>
              </View>
              </>}
            </Transition.Boundary>
          </ActionCard>
        ))}
      </EdgeScrollView>
      {creating && <HabitForm quick source={creating} close={closeCreate} onCreated={() => void load()} />}
    </View>
  );
}
const s = StyleSheet.create({
  stacked: { gap: 10 },
  step: { minWidth: 46, minHeight: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  fill: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  spread: { flexDirection: 'row', justifyContent: 'space-between' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  heading: { fontSize: 20, fontWeight: '600', flexShrink: 1 },
  name: { fontSize: 17, fontWeight: '600', marginBottom: 3 },
  label: { fontWeight: '600', fontSize: 14 },
  fab: { flex: 1, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  menuItem: { paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12 },
  sheetHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
  },
  close: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  chip: { borderRadius: 14, paddingHorizontal: 13, paddingVertical: 9 },
  input: {
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    minHeight: 44,
  },
  swatch: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  action: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    borderRadius: 13,
    paddingHorizontal: 22,
  },
  badge: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 17, padding: 16, gap: 11 },
  track: { height: 5, borderRadius: 4 },
  empty: { alignItems: 'center', gap: 16, paddingTop: 88 },
});
