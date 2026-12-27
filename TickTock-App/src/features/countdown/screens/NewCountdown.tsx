import { useRef, useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTranslation } from '@/shared/i18n';
import type { AnnualDate } from '@/shared/types';
import { QuickTimerDialog, useColors, type TimerOrigin } from '../components/TimerEditor';
import CountdownPicker, { type PickerMode, type Selection } from '../components/CountdownPicker';
import { prepareAlarm } from '@/features/focus/focusAlarm';
import { countdownDate, countdownTarget, localDay } from '../countdownDate';
import { changeCalendar, currentDay, dayDifference, isoDay, nextAnnual, parseDay, type CountdownKind } from '../annualDate';
import { displayDate, solarLabel, weekday } from '../labels';
import { saveCountdown } from '../countdownEvents';
import { ActionRow } from '@/shared/components/ui/ActionRow';
import type { BatchEditor, SavedOperation } from '@/features/ai/batchEditor';

export type CountdownInitial = { editId?: string; title?: string; date?: string; color?: string };
type AnnualKind = AnnualDate['kind'];
const types: CountdownKind[] = ['countdown', 'birthday', 'anniversary'];
const labels = {
  countdown: ['普通倒计时', '新建倒计时', '编辑倒计时', '创建倒计时', '事件名称', '目标日期'],
  birthday: ['生日', '新建生日', '编辑生日', '创建生日', '生日名称', '出生月日'],
  anniversary: ['纪念日', '新建纪念日', '编辑纪念日', '创建纪念日', '纪念日名称', '起始日期'],
};
const colors = { countdown: '#108345', birthday: '#DC506E', anniversary: '#B57114' };

export function CountdownEditor({ initial = {}, close, source, batch }: {
  batch?: BatchEditor;
  initial?: CountdownInitial & { annual?: AnnualDate | null }; close: () => void; source?: TimerOrigin;
}) {
  const tr = useTranslation();
  const editing = !!initial.editId;
  const c = useColors();
  const original = countdownDate(initial.date);
  const today = currentDay();
  const [kind, setKind] = useState<CountdownKind>(initial.annual?.kind ?? 'countdown');
  const result = useRef<SavedOperation | null>(null);
  const [missingDate, setMissingDate] = useState(!!batch && initial.date === '');
  const [title, setTitle] = useState(initial.title ?? '');
  const [singleDay, setSingleDay] = useState(() => {
    if (original.day && Number.isFinite(Date.parse(original.day))) return original.day;
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    return localDay(tomorrow);
  });
  const [dates, setDates] = useState<Record<AnnualKind, AnnualDate>>(() => {
    const now = parseDay(today);
    return {
      birthday: initial.annual?.kind === 'birthday' ? initial.annual :
        { ...now, kind: 'birthday', lunar: false, year: null },
      anniversary: initial.annual?.kind === 'anniversary' ? initial.annual :
        { ...now, kind: 'anniversary', lunar: false },
    };
  });
  const [ring, setRing] = useState(!!original.time);
  const [time, setTime] = useState(original.time || '09:00');
  const [mode, setMode] = useState<PickerMode>();
  const [creating, setCreating] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const saving = useRef(false);
  const input = useRef<TextInput>(null);
  const annual = kind === 'countdown' ? null : dates[kind];
  const next = annual && nextAnnual(annual, today);
  const day = next?.day ?? singleDay;
  const date = annual ? { ...annual, year: annual.year ?? next!.year } : parseDay(day);
  const dateText = annual ? displayDate(kind === 'birthday' ? { ...annual, year: null } : annual) : solarLabel(day);
  const names = labels[kind];
  const remaining = dayDifference(day, today);
  const when = tr('{0}（{1}）', solarLabel(day, day.slice(0, 4) !== today.slice(0, 4)), weekday(day));
  const note = annual ? (remaining === 0 ? tr('每年重复，今天是 {0}', when) : tr('每年重复，下次是 {0}', when)) : when + ' · ' +
    (remaining === 0 ? tr('今天') : remaining > 0 ? tr('还有 {0} 天', remaining) : tr('已过 {0} 天', -remaining));

  function setAnnual(value: AnnualDate) {
    setDates(prev => ({ ...prev, [value.kind]: value }));
    setError('');
  }

  const handleCreate = async () => {
    if (saving.current || saved || !title.trim() || (batch && !batch.canSave())) return;
    if (!annual && (missingDate || (batch && day < today))) {
      setError(tr('请选择有效的目标日期'));
      return;
    }
    const alarm = ring ? time : '';
    const targetDate = countdownTarget(day, alarm, initial.date);
    if (!targetDate || (!annual && alarm && targetDate !== initial.date && Date.parse(targetDate) <= Date.now())) {
      setError(tr('请选择有效的未来响铃时间'));
      return;
    }
    saving.current = true;
    setCreating(true);
    setError('');
    try {
      await saveCountdown(initial.editId, {
        title: title.trim(), targetDate, annual,
        color: initial.color && kind === (initial.annual?.kind ?? 'countdown') ? initial.color : colors[kind],
      });
      Keyboard.dismiss();
      if (batch) result.current = { title: title.trim(), draft: { kind: 'countdown', title: title.trim(), date: targetDate } };
      setSaved(true);
      if (alarm && targetDate !== initial.date) void prepareAlarm('countdown');
    } catch {
      setError(editing ? tr('保存失败，请重试') : tr('创建失败，请重试'));
    } finally {
      saving.current = false;
      setCreating(false);
    }
  };
  const open = (panel: PickerMode) => {
    Keyboard.dismiss();
    setMode(panel);
    setError('');
  };
  const cancel = () => setMode(undefined);
  const confirm = (selection: Selection | null) => {
    if (mode === 'time' && selection) setTime(selection.time);
    else if (annual) {
      if (!selection) setAnnual({ ...annual, year: null });
      else setAnnual({
        ...annual, month: selection.month, day: selection.day,
        year: mode === 'year' || annual.year !== null ? selection.year : null,
      });
    } else if (selection) {
      setSingleDay(isoDay(selection));
      setMissingDate(false);
    }
    cancel();
  };
  const picker = mode ? { cancel, content: <CountdownPicker mode={mode} date={date}
    time={time} lunar={!!annual?.lunar} birthday={kind === 'birthday'} yearless={annual?.year === null}
    cancel={cancel} confirm={confirm} /> } : undefined;
  const field = (label: string, value: string, panel: PickerMode) =>
    <Pressable accessibilityRole="button" accessibilityLabel={label + ' ' + value} style={s.line} onPress={() => open(panel)}>
      <Text style={[s.label, { color: c.muted }]}>{label}</Text>
      <View style={s.value}>
        <Text style={{ color: c.text, flexShrink: 1, textAlign: 'right' }}>{value}</Text>
        <Ionicons name="chevron-down" size={16} color={c.muted} />
      </View>
    </Pressable>;

  return <QuickTimerDialog title={tr(names[editing ? 2 : 1])} header={batch?.header(creating || saved)}
    close={() => batch && result.current ? batch.onSaved(result.current) : close()} source={source}
    saved={saved} busy={creating || saved} picker={picker}>
    {(_, dismiss) => <>
      {!batch && <View style={{ flexDirection: 'row', marginHorizontal: -7 }}>
        {types.map(option => <Pressable key={option} accessibilityRole="tab"
          accessibilityState={{ selected: kind === option }} disabled={creating}
          style={[s.tab, { flex: option === 'countdown' ? 1.2 : 1 }]}
          onPress={() => { Keyboard.dismiss(); setKind(option); setError(''); }}>
          <Text style={{ textAlign: 'center', color: kind === option ? c.accent : c.muted,
            fontWeight: kind === option ? '700' : '400' }}>{tr(labels[option][0])}</Text>
          {kind === option && <View style={[s.underline, { backgroundColor: c.accent }]} />}
        </Pressable>)}
      </View>}
      <View style={[s.title, { borderColor: c.line }]}>
        <TextInput ref={input} style={{ fontWeight: '600', flex: 1, color: c.text, fontSize: 17, minHeight: 48, paddingHorizontal: 0 }}
          placeholder={tr(names[4])} accessibilityLabel={tr(names[4])} maxLength={200}
          placeholderTextColor={c.muted} value={title} onChangeText={setTitle} returnKeyType="done" />
        <Pressable accessibilityRole="button" accessibilityLabel={tr('编辑名称')} hitSlop={8} onPress={() => input.current?.focus()}>
          <Ionicons name="pencil-outline" size={17} color={c.muted} />
        </Pressable>
      </View>
      {annual && <View style={s.line}>
        <Text style={[s.label, { color: c.muted }]}>{tr('历法')}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginRight: -8 }}>
          {[false, true].map(lunar => <Pressable key={String(lunar)} accessibilityRole="radio"
            accessibilityState={{ checked: annual.lunar === lunar }}
            onPress={() => { Keyboard.dismiss(); if (annual.lunar !== lunar) setAnnual(changeCalendar(annual, today)); }}
            style={s.calendar}>
            {lunar && <View style={{ width: 1, height: 14, position: 'absolute', left: 0, backgroundColor: c.line }} />}
            <Text style={{ color: annual.lunar === lunar ? c.accent : c.muted,
              fontWeight: annual.lunar === lunar ? '700' : '400' }}>{tr(lunar ? '农历' : '公历')}</Text>
          </Pressable>)}
        </View>
      </View>}
      {field(tr(names[5]), missingDate ? tr('请选择日期') : dateText, 'date')}
      {kind === 'birthday' && field(tr('出生年份'), annual?.year ? tr('{0}年', annual.year) : tr('选填'), 'year')}
      {Platform.OS === 'android' && <View style={s.line}>
        <Text style={[s.label, { flex: 1, color: c.muted }]}>{tr('到点响铃')}</Text>
        {ring && <Pressable accessibilityRole="button" accessibilityLabel={tr('响铃时间') + ' ' + time}
          onPress={() => open('time')} style={s.value}>
          <Text style={{ color: c.accent, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{time}</Text>
          <Ionicons name="chevron-down" size={16} color={c.muted} />
        </Pressable>}
        <Switch value={ring} accessibilityLabel={tr('到点响铃')} onValueChange={v => {
          Keyboard.dismiss(); setRing(v); setError('');
        }} trackColor={{ false: '#CBD4D0', true: c.accent }} thumbColor="#FFFFFF" />
      </View>}
      {!missingDate && <View style={s.note}>
        <Ionicons name="calendar-outline" size={15} color={c.accent} />
        <Text style={{ color: c.muted, flex: 1, fontSize: 12.5 }}>{note}</Text>
      </View>}
      {!!error && <Text accessibilityLiveRegion="polite" style={{ color: '#D34E42', marginBottom: 10 }}>{error}</Text>}
      <ActionRow color={c.accent} style={missingDate ? { marginTop: 14 } : undefined}
        secondary={{ label: tr('取消'), onPress: dismiss, disabled: creating || saved }}
        primary={{ label: creating ? tr('保存中…') : editing ? tr('保存修改') : tr(names[3]),
          disabled: !title.trim() || creating || saved || missingDate, onPress: handleCreate }} />
    </>}
  </QuickTimerDialog>;
}

const s = StyleSheet.create({
  tab: { minHeight: 46, paddingVertical: 10, justifyContent: 'center', alignItems: 'center' },
  underline: { position: 'absolute', bottom: 0, height: 3, width: 24, borderRadius: 2 },
  title: { flexDirection: 'row', alignItems: 'center', gap: 8, borderBottomWidth: StyleSheet.hairlineWidth, marginTop: 6, marginBottom: 6 },
  line: { flexDirection: 'row', minHeight: 44, gap: 8, alignItems: 'center', justifyContent: 'space-between' },
  label: { flexShrink: 1 },
  value: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1, minHeight: 44 },
  calendar: { paddingHorizontal: 10, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  note: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 8, marginBottom: 17 },
});
