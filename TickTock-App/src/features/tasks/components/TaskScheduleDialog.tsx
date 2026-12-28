import { useState } from 'react';
import { Keyboard, Pressable, Switch, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import Animated, { FadeIn } from 'react-native-reanimated';
import { appLocale, useTranslation } from '@/shared/i18n';
import { useUIStore } from '@/state/ui/useUIStore';
import { MotionModal } from '@/shared/components/ui/MotionWindow';
import EdgeScrollView from '@/shared/components/ui/EdgeScrollView';
import {
  adjustRestDay,
  completionPreview,
  dayBit,
  dayInZone,
  reminderAt,
  reminderClock,
  reminderDay,
  nextDueDate,
  todayInZone,
  schedulePreview,
  shiftReminder,
  type RepeatUnit,
  type RestPolicy,
} from '@/shared/lib/taskSchedule';
import { assertScheduleSupported, needsWorkCalendar } from '../api/workCalendar';
import { dayInfo } from '@/shared/lib/workCalendar';
import SchedulePreview from './SchedulePreview';
import CompletionIntervalDropdown, { intervalText } from './CompletionIntervalDropdown';
import CompletionPreview from './CompletionPreview';
import RepeatDateDropdown from './RepeatDateDropdown';
import { MenuHost } from '@/shared/components/ui/AnchoredMenu';
import SettingsDropdown from '@/features/settings/components/SettingsDropdown';
import ReminderTimeDropdown from './ReminderTimeDropdown';
import CalendarPicker from '@/shared/components/ui/CalendarPicker';
import type { RepeatRule, Task } from '@/shared/types';

export type Schedule = Pick<
  Task,
  | 'repeat'
  | 'reminder'
  | 'repeatDays'
  | 'repeatAnchor'
  | 'scheduleZone'
  | 'repeatMonth'
  | 'repeatInterval'
  | 'repeatUnit'
  | 'legalWorkday'
  | 'restPolicy'
>;
const policies: Record<RestPolicy, string> = {
  none: '正常执行',
  previous: '提前至上一个工作日',
  next: '顺延至下一个工作日',
  skip: '跳过本次',
};
const policyIcons = {
  none: 'arrow-forward',
  previous: 'arrow-back',
  next: 'return-down-forward',
  skip: 'play-skip-forward-outline',
} as const;
const rules: Record<RepeatRule, string> = {
  none: '不重复',
  daily: '每天',
  weekday: '工作日',
  weekly: '每周',
  monthly: '每月',
  yearly: '每年',
  completion: '完成后重复',
};
const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const order = [1, 2, 3, 4, 5, 6, 0];

// A deferred occurrence can sit in the next month or year. Reopen it at its
// original slot so changing only the policy doesn't skip a full period.
function originalSlot(date: string, value: Schedule) {
  if (value.restPolicy !== 'next' || !dayInfo(date).working) return date;
  const yesterday = new Date(Date.parse(date + 'T00:00:00Z') - 86400000).toISOString().slice(0, 10);
  const before = adjustRestDay(yesterday, 'previous');
  if (!before || before === yesterday) return date;
  const start = nextDueDate(before, 'daily');
  const [first] = schedulePreview(
    start,
    value.repeat,
    value.repeatDays || dayBit(date),
    value.repeatAnchor || Number(date.slice(8)),
    { ...value, repeatMonth: value.repeatMonth || Number(date.slice(5, 7)) },
    1,
  );
  return first?.actual === date ? first.nominal : date;
}

export function scheduleText(value: Schedule, date: string, tr: ReturnType<typeof useTranslation>) {
  const days = value.repeatDays || dayBit(date);
  const rule =
    value.repeat === 'weekday'
      ? tr(value.legalWorkday ? '法定工作日' : '周一至周五')
      : value.repeat === 'yearly'
        ? tr(
            '每年{0}月{1}日',
            value.repeatMonth || Number(date.slice(5, 7)),
            value.repeatAnchor || Number(date.slice(8)),
          )
        : value.repeat === 'monthly'
          ? tr('每月{0}日', value.repeatAnchor || Number(date.slice(8)))
          : value.repeat === 'weekly'
            ? tr(
                '每{0}',
                order
                  .filter((i) => days & (1 << i))
                  .map((i) => tr(weekdays[i]))
                  .join(appLocale() === 'en-US' ? ', ' : '、'),
              )
            : value.repeat === 'completion'
              ? tr('完成后 {0}', intervalText(value.repeatInterval ?? 7, value.repeatUnit ?? 'day', tr))
              : tr(rules[value.repeat]);
  return Number.isFinite(Date.parse(value.reminder))
    ? rule + ' · ' + reminderClock(value.reminder, value.scheduleZone)
    : rule;
}

export default function TaskScheduleDialog({
  value,
  date,
  title,
  completedAt,
  close,
  save,
  dateEdited = false,
  draft = false,
}: {
  value: Schedule;
  date: string;
  title: string;
  completedAt?: string | null;
  close: () => void;
  save: (value: Schedule, due: string) => void;
  dateEdited?: boolean;
  draft?: boolean;
}) {
  const tr = useTranslation();
  const dark = useUIStore((s) => s.isDark);
  const paper = dark ? '#202936' : '#FFFFFF',
    ink = dark ? '#F1F5F9' : '#182331';
  const soft = dark ? '#303B49' : '#EEF3FA',
    accent = dark ? '#9DBDFF' : '#255CC2';
  const muted = dark ? '#AFBDCF' : '#5F6D81',
    orange = dark ? '#FFBB77' : '#A64D0A';
  const zone = value.scheduleZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const hasTime = Number.isFinite(Date.parse(value.reminder));
  const clock = hasTime ? reminderClock(value.reminder, zone) : '09:00';
  const [rule, setRule] = useState(value.repeat);
  const [menu, setMenu] = useState<'rule' | 'time' | 'preset' | 'anchor' | 'rest' | 'interval' | null>(null);
  const [preset, setPreset] = useState<'10 分钟后' | '明天 9 点' | null>(null);
  const closeMenu = () => setMenu(null);
  const { width, fontScale } = useWindowDimensions();
  const compactWeek = width < 315 || fontScale > 1.25;
  const [days, setDays] = useState(value.repeatDays || dayBit(date));
  const [enabled, setEnabled] = useState(hasTime);
  const [alertOverride, setAlertDay] = useState<string | null>(null);
  const [pickingDay, setPickingDay] = useState(false);
  const [time, setTime] = useState(clock);
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const [legal, setLegal] = useState(!!value.legalWorkday);
  const [decision, setDecision] = useState<'keep' | 'move' | null>(null);
  const [policy, setPolicy] = useState<RestPolicy>(value.restPolicy ?? 'none');
  const [anchor, setAnchor] = useState(value.repeatAnchor || Number(date.slice(8)));
  const [month, setMonth] = useState(value.repeatMonth || Number(date.slice(5, 7)));
  const [count, setCount] = useState(value.repeatInterval ?? 7);
  const [unit, setUnit] = useState<RepeatUnit>(value.repeatUnit ?? 'day');
  const afterCompletion = rule === 'completion';
  const periodic = rule === 'weekly' || rule === 'monthly' || rule === 'yearly';
  const byDate = rule === 'monthly' || rule === 'yearly';
  const options = {
    legalWorkday: rule === 'weekday' && legal,
    restPolicy: periodic || afterCompletion ? policy : ('none' as const),
    repeatMonth: rule === 'yearly' ? month : null,
    repeatInterval: afterCompletion ? count : 7,
    repeatUnit: afterCompletion ? unit : ('day' as const),
  };
  const weekdayConflict =
    rule === 'weekday' &&
    (legal ? !dayInfo(date).working : !(dayBit(date) & 62)) &&
    (dateEdited || value.repeat !== 'weekday' || legal !== !!value.legalWorkday);
  const changed =
    dateEdited ||
    rule !== value.repeat ||
    (periodic && policy !== (value.restPolicy ?? 'none')) ||
    (rule === 'weekly' && days !== (value.repeatDays || dayBit(date))) ||
    (byDate && anchor !== (value.repeatAnchor || Number(date.slice(8)))) ||
    (rule === 'yearly' && month !== (value.repeatMonth || Number(date.slice(5, 7))));
  const invalidDays = rule === 'weekly' && !days;
  const movedWorkday = weekdayConflict ? nextDueDate(date, rule, date, days, anchor, options) : null;
  const base = periodic && !dateEdited && rule === value.repeat ? originalSlot(date, value) : date;
  const start = movedWorkday && decision === 'move' ? movedWorkday : base;
  const rows =
    invalidDays || (!periodic && rule !== 'weekday') ? [] : schedulePreview(start, rule, days, anchor, options);
  const first =
    periodic && changed && !invalidDays
      ? (rows.find((row) => row.actual)?.actual ?? nextDueDate(date, rule, date, days, anchor, options))
      : weekdayConflict && decision === 'move'
        ? movedWorkday
        : date;
  const due = first ?? date;
  // An uncompleted task has no next date yet. Only the preview assumes an on-time completion.
  const finished = afterCompletion && completedAt ? dayInZone(completedAt, zone) : '';
  // An imported task can have no due date. Keep it undated until the user explicitly chooses a date.
  const previewBase = finished || due || todayInZone(zone);
  const preview = afterCompletion ? completionPreview(previewBase, options) : null;
  const valid = preview ? !!preview.actual : !invalidDays && !!first && (!weekdayConflict || !!decision);
  const adjustedReminder =
    hasTime && date !== due ? shiftReminder(value.reminder, date, due, zone) : value.reminder;
  const alertDay = alertOverride ?? (adjustedReminder ? reminderDay(adjustedReminder, zone) : due || todayInZone(zone));
  const dateText = (day: string) => tr('{0}月{1}日', Number(day.slice(5, 7)), Number(day.slice(8)));
  const commit = async () => {
    if (!valid || busy) return;
    const reminder = !enabled
      ? ''
      : hasTime && time === clock && alertDay === reminderDay(value.reminder, zone)
        ? value.reminder
        : reminderAt(alertDay + 'T' + time + ':00', zone);
    setError('');
    const schedule = {
      repeat: rule,
      repeatDays: rule === 'weekly' ? days : 0,
      repeatAnchor: byDate ? anchor : null,
      ...options,
      scheduleZone: zone,
      reminder,
    };
    // New tasks can preview a schedule before an account write. Existing tasks autosave.
    if (!draft && (afterCompletion || needsWorkCalendar({ ...schedule, date: due }))) {
      setBusy(true);
      try {
        await assertScheduleSupported({ ...schedule, date: due });
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : tr(
          afterCompletion ? '无法确认完成后重复支持情况，请联网后重试' : '无法确认调休规则支持情况，请联网后重试',
        ));
        return;
      } finally {
        setBusy(false);
      }
    }
    if (enabled) {
      if (reminder !== value.reminder && Date.parse(reminder) <= Date.now()) {
        setError(tr('请选择未来的提醒时间，或调整截止日期'));
        return;
      }
      setBusy(true);
      try {
        const {
          allowReminders,
        }: typeof import('@/features/local/reminders') = require('@/features/local/reminders');
        if (!(await allowReminders())) {
          setError(tr('请在系统设置中允许通知'));
          return;
        }
      } catch {
        setError(tr('提醒未能保存'));
        return;
      } finally {
        setBusy(false);
      }
    }
    Keyboard.dismiss();
    save(schedule, due);
  };
  function applyPreset(choice: '10 分钟后' | '明天 9 点') {
    setPreset(choice);
    setError('');
    if (choice === '明天 9 点') {
      setAlertDay(nextDueDate(todayInZone(zone), 'daily'));
      setTime('09:00');
      return;
    }
    const instant = new Date(Date.now() + 600_000).toISOString();
    setAlertDay(reminderDay(instant, zone));
    setTime(reminderClock(instant, zone));
  }
  return (
    <MotionModal
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={() => {
        if (!busy) close();
      }}
    >
      <MenuHost>
        <SafeAreaView
          style={{
            flex: 1,
            backgroundColor: 'rgba(10,20,35,0.38)',
            paddingHorizontal: 14,
            justifyContent: 'center',
            alignItems: 'center',
          }}
        >
          <Pressable
            accessibilityLabel={tr('关闭')}
            disabled={busy}
            onPress={close}
            style={{ position: 'absolute', inset: 0 }}
          />
          <EdgeScrollView
            edgeColor={paper}
            edgeRadius={20}
            showsVerticalScrollIndicator={false}
            style={{
              width: '100%',
              maxWidth: 390,
              flexGrow: 0,
              flexShrink: 1,
              borderRadius: 20,
              backgroundColor: paper,
            }}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 12, paddingBottom: 18, gap: 4 }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="repeat-outline" size={24} color={accent} />
              <Text accessibilityRole="header" style={{ flex: 1, fontSize: 20, fontWeight: '700', color: ink }}>
                {tr('重复与提醒')}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={tr('关闭')}
                disabled={busy}
                onPress={close}
                style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
              >
                <Ionicons name="close" size={22} color={ink} />
              </Pressable>
            </View>
            <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', paddingBottom: 5 }}>
              {!!title && (
                <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: 13, color: muted }}>
                  {title}
                </Text>
              )}
              <Text style={{ fontSize: 13, color: muted }}>
                {title ? '·  ' : ''}
                {date || tr('未设置截止日期')}
              </Text>
              {date !== due && (
                <Text style={{ fontSize: 13, color: accent }}>
                  → {date.slice(0, 4) === due.slice(0, 4) ? dateText(due) : due}
                </Text>
              )}
            </View>
            <SettingsDropdown
              title={tr('重复频率')}
              fitOptions
              menuWidth={appLocale() === 'zh-CN' ? 196 : 260}
              value={tr(rules[rule])}
              edgeAligned
              open={menu === 'rule'}
              onOpen={() => setMenu('rule')}
              onClose={closeMenu}
              options={(Object.keys(rules) as RepeatRule[]).map((key) => ({
                key,
                label: tr(rules[key]),
                checked: rule === key,
                icon: key === 'completion' ? 'checkmark-circle-outline' : 'repeat-outline',
                onSelect: () => {
                  if (key === 'yearly')
                    setAnchor((d) => Math.min(d, new Date(Date.UTC(2000, month, 0)).getUTCDate()));
                  setRule(key);
                  setDecision(null);
                  setError('');
                },
              }))}
            />
            {rule === 'weekday' && (
              <Animated.View entering={FadeIn.duration(160)}>
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    minHeight: 44,
                  }}
                >
                  <Text style={{ fontSize: 16, color: ink, flex: 1 }}>{tr('跟随法定调休')}</Text>
                  <Switch
                    accessibilityLabel={tr('跟随法定调休')}
                    value={legal}
                    onValueChange={(v) => {
                      setLegal(v);
                      setDecision(null);
                      setError('');
                    }}
                    trackColor={{ true: accent }}
                    thumbColor={legal ? '#FFFFFF' : undefined}
                  />
                </View>
                <Text style={{ color: muted, fontSize: 13 }}>
                  {tr(legal ? '放假跳过，周末补班照常重复' : '固定周一至周五，节假日也重复')}
                </Text>
                {weekdayConflict && !decision && movedWorkday && (
                  <>
                    <Text style={{ color: orange, marginTop: 10, fontSize: 13 }}>
                      {tr('{0}是休息日，本次如何安排？', dateText(date))}
                    </Text>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap' }}>
                      <Pressable
                        accessibilityRole="button"
                        style={{ minHeight: 44, justifyContent: 'center' }}
                        onPress={() => setDecision('keep')}
                      >
                        <Text style={{ color: muted }}>{tr('仅本次保留')}</Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        style={{ minHeight: 44, justifyContent: 'center' }}
                        onPress={() => setDecision('move')}
                      >
                        <Text style={{ color: accent }}>{tr('顺延至 {0}', dateText(movedWorkday))}</Text>
                      </Pressable>
                    </View>
                  </>
                )}
              </Animated.View>
            )}
            {rule === 'weekly' && (
              <Animated.View entering={FadeIn.duration(160)} style={{ gap: 10, paddingVertical: 5 }}>
                <Text style={{ color: ink, fontSize: 16 }}>{tr('重复日期')}</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
                  {order.map((i) => {
                    const selected = !!(days & (1 << i)),
                      label = tr(weekdays[i]);
                    return (
                      <Pressable
                        key={i}
                        accessibilityRole="button"
                        accessibilityLabel={label}
                        accessibilityState={{ selected }}
                        onPress={() => setDays((v) => v ^ (1 << i))}
                        style={{
                          minWidth: compactWeek ? 48 : 32,
                          flexGrow: compactWeek ? 0 : 1,
                          flexBasis: compactWeek ? '21%' : 0,
                          minHeight: 44,
                          paddingHorizontal: 2,
                          backgroundColor: selected ? accent : soft,
                          borderRadius: 9,
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Text
                          style={{
                            color: selected ? (dark ? '#132538' : '#FFF') : ink,
                            fontWeight: selected ? '700' : '500',
                          }}
                        >
                          {label.replace(/^周/, '')}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                {invalidDays && <Text style={{ color: orange }}>{tr('请至少选择一天')}</Text>}
              </Animated.View>
            )}
            {byDate && (
              <RepeatDateDropdown
                yearly={rule === 'yearly'}
                month={month}
                day={anchor}
                select={(m, d) => {
                  setMonth(m);
                  setAnchor(d);
                  setError('');
                }}
                open={menu === 'anchor'}
                onOpen={() => setMenu('anchor')}
                onClose={closeMenu}
              />
            )}
            {rule === 'monthly' && anchor > 28 && (
              <Text style={{ fontSize: 12, color: muted }}>
                {tr('当月没有 {0} 日时取月末，次月仍按 {0} 日计算', anchor)}
              </Text>
            )}
            {rule === 'yearly' && month === 2 && anchor === 29 && (
              <Text style={{ fontSize: 12, color: muted }}>{tr('平年按 2 月 28 日计算，闰年恢复 29 日')}</Text>
            )}
            {afterCompletion && (
              <Animated.View entering={FadeIn.duration(160)}>
                <CompletionIntervalDropdown
                  count={count}
                  unit={unit}
                  open={menu === 'interval'}
                  onOpen={() => setMenu('interval')}
                  onClose={closeMenu}
                  confirm={(amount, period) => {
                    setCount(amount);
                    setUnit(period);
                    setError('');
                  }}
                />
              </Animated.View>
            )}
            {(periodic || afterCompletion) && (
              <SettingsDropdown
                title={tr('遇休息日')}
                value={tr(policies[policy])}
                edgeAligned
                menuWidth={appLocale() === 'zh-CN' ? 238 : 276}
                open={menu === 'rest'}
                onOpen={() => setMenu('rest')}
                onClose={closeMenu}
                options={(Object.keys(policies) as RestPolicy[]).map((key) => ({
                  key,
                  label: tr(policies[key]),
                  icon: policyIcons[key],
                  checked: key === policy,
                  onSelect: () => {
                    setPolicy(key);
                    setError('');
                  },
                }))}
              />
            )}
            {!!rows.length && <SchedulePreview rows={rows} rule={rule} />}
            {preview && (
              <CompletionPreview
                base={previewBase}
                completed={!!finished}
                interval={intervalText(count, unit, tr)}
                policy={policy}
                preview={preview}
              />
            )}
            {!first && !afterCompletion && (
              <Text style={{ color: orange, fontSize: 13 }}>
                {tr('已公布的日历内没有可执行日期，请调整重复规则')}
              </Text>
            )}
            <View
              style={{
                minHeight: 46,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <Text className="flex-1 text-base" style={{ color: dark ? '#F3F4F6' : '#1F2937' }}>
                {tr('到点提醒')}
              </Text>
              <Switch
                accessibilityLabel={tr('到点提醒')}
                value={enabled}
                trackColor={{ true: accent }}
                thumbColor={enabled ? '#FFFFFF' : undefined}
                onValueChange={setEnabled}
              />
            </View>
            {enabled && (
              <>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setPickingDay(true)}
                  style={{
                    minHeight: 44,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <Text style={{ color: ink, flexShrink: 1 }}>{tr('提醒日期')}</Text>
                  <Text style={{ color: accent }}>{alertDay}</Text>
                </Pressable>
                <ReminderTimeDropdown
                  value={time}
                  open={menu === 'time'}
                  onOpen={() => setMenu('time')}
                  onClose={closeMenu}
                  onConfirm={(next) => {
                    setTime(next);
                    setPreset(null);
                    setError('');
                  }}
                />
                <SettingsDropdown
                  title={tr('快捷提醒')}
                  value={tr(preset ?? '选择预设')}
                  edgeAligned
                  open={menu === 'preset'}
                  onOpen={() => setMenu('preset')}
                  onClose={closeMenu}
                  options={(['10 分钟后', '明天 9 点'] as const).map((key) => ({
                    key,
                    label: tr(key),
                    checked: preset === key,
                    icon: 'alarm-outline',
                    onSelect: () => applyPreset(key),
                  }))}
                />
              </>
            )}
            {!!error && (
              <Text accessibilityLiveRegion="polite" style={{ color: dark ? '#FF9B92' : '#AD3329' }}>
                {error}
              </Text>
            )}
            <Pressable
              accessibilityRole="button"
              disabled={!valid || busy}
              onPress={commit}
              style={{
                marginTop: 6,
                minHeight: 46,
                justifyContent: 'center',
                alignItems: 'center',
                borderRadius: 12,
                backgroundColor: accent,
                opacity: !valid || busy ? 0.5 : 1,
              }}
            >
              <Text style={{ color: dark ? '#132538' : '#FFF', fontWeight: '700' }}>{tr('保存时间安排')}</Text>
            </Pressable>
          </EdgeScrollView>
          {pickingDay && (
            <CalendarPicker
              visible
              selectedDate={alertDay}
              onSelect={(day) => {
                setAlertDay(day);
                setPreset(null);
                setError('');
                setPickingDay(false);
              }}
              onClose={() => setPickingDay(false)}
            />
          )}
        </SafeAreaView>
      </MenuHost>
    </MotionModal>
  );
}
