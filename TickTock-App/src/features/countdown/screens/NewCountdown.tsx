import { useTranslation } from '@/shared/i18n';
import { useRef, useState } from 'react';
import { Keyboard, Platform, Pressable, Text, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { QuickTimerAction, QuickTimerDialog, useColors, type TimerOrigin } from '../components/TimerEditor';
import CalendarPicker from '@/shared/components/ui/CalendarPicker';
import ReminderTimeDropdown from '@/features/tasks/components/ReminderTimeDropdown';
import { prepareAlarm } from '@/features/focus/focusAlarm';
import { countdownDate, countdownTarget } from '../countdownDate';
import { saveCountdown } from '../countdownEvents';
const COLORS = ['#34756B', '#447DC3', '#B95C47', '#AB7833', '#9065AC', '#62728A'];
const colorLabels = ['绿色', '蓝色', '红色', '棕色', '紫色', '灰色'];
export type CountdownInitial = { editId?: string; title?: string; date?: string; color?: string };
export function CountdownEditor({ initial = {}, close, source }: {
  initial?: CountdownInitial; close: () => void; source?: TimerOrigin;
}) {
  const tr = useTranslation();
  const editing = !!initial.editId;
  const colors = useColors();
  const [title, setTitle] = useState(initial.title ?? '');
  const [selectedDate, setSelectedDate] = useState(() => countdownDate(initial.date).day);
  const [alarmTime, setAlarmTime] = useState(() => countdownDate(initial.date).time);
  const [timeOpen, setTimeOpen] = useState(false);
  const [selectedColor, setSelectedColor] = useState(initial.color || COLORS[0]);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const saving = useRef(false);
  const handleCreate = async () => {
    if (saving.current || saved || !title.trim() || !selectedDate) return;
    const targetDate = countdownTarget(selectedDate, alarmTime, initial.date);
    if (!targetDate || (alarmTime && targetDate !== initial.date && Date.parse(targetDate) <= Date.now())) {
      setError(tr('请选择有效的未来响铃时间'));
      return;
    }
    saving.current = true;
    setCreating(true);
    setError('');
    try {
      const data = {
        title: title.trim(),
        targetDate,
        color: selectedColor,
      };
      await saveCountdown(initial.editId, data);
      Keyboard.dismiss();
      setSaved(true);
      if (alarmTime && targetDate !== initial.date) void prepareAlarm('countdown');
    } catch {
      setError(editing ? tr("保存失败，请重试") : tr("创建失败，请重试"));
    } finally {
      saving.current = false;
      setCreating(false);
    }
  };

  const handleDateSelect = (date: string) => {
    setSelectedDate(date);
    setCalendarOpen(false);
  };

  const heading = editing ? tr("编辑倒计时") : tr("新建倒计时");
  const fields = <>
        {/* Title */}
        <Text style={{ color: colors.muted, fontWeight: '600' }}>{tr("事件名称")}</Text>
        <TextInput
          className="rounded-xl px-3 py-3 text-base"
          style={{ backgroundColor: colors.field, color: colors.text }}
          placeholder={tr("事件名称")}
          accessibilityLabel={tr("事件名称")}
          placeholderTextColor="#9CA3AF"
          value={title}
          onChangeText={setTitle}
        />

        {/* Date */}
        <Text style={{ color: colors.muted, fontWeight: '600' }}>{tr("目标日期")}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={`${tr("选择日期")} ${selectedDate}`}
          className="rounded-xl px-3 py-3 flex-row items-center justify-between"
          style={{ backgroundColor: colors.field }} onPress={() => { Keyboard.dismiss(); setCalendarOpen(true); }}
        >
          <Text style={{ color: selectedDate ? colors.text : colors.muted }} className={selectedDate ? 'text-gray-800 text-base' : 'text-gray-400 text-base'}>
            {selectedDate || tr("选择日期")}
          </Text>
          <Ionicons name="calendar-outline" size={20} color="#6B7280" />
        </Pressable>

        {Platform.OS === 'android' && <ReminderTimeDropdown title={tr('响铃时间')} emptyLabel={tr('不响铃')}
          value={alarmTime} open={timeOpen} onOpen={() => { Keyboard.dismiss(); setTimeOpen(true); }}
          onClose={() => setTimeOpen(false)} onConfirm={setAlarmTime} />}

        {/* Color picker */}
        <Text style={{ color: colors.muted, fontWeight: '600' }}>{tr("选择颜色")}</Text>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {COLORS.map((color, i) => (
            <Pressable
              key={color}
              onPress={() => setSelectedColor(color)}
              accessibilityRole="radio" accessibilityLabel={tr(colorLabels[i])} accessibilityState={{ checked: selectedColor === color }}
              style={{ flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
            >
              <View style={{ width: 25, height: 25, borderRadius: 13, backgroundColor: color, alignItems: 'center', justifyContent: 'center' }}>
                {selectedColor === color && <Ionicons name="checkmark" size={17} color="#fff" />}
              </View>
            </Pressable>
          ))}
        </View>

        {/* Submit */}
        {!!error && <Text accessibilityLiveRegion="polite" style={{ color: '#D34E42' }}>{error}</Text>}
        <View style={{ flexDirection: 'row' }}><QuickTimerAction label={creating ? tr("保存中…") : editing ? tr("保存") : tr("创建")}
          onPress={handleCreate} disabled={!title.trim() || !selectedDate || creating} /></View>
      {/* Calendar picker */}
      <CalendarPicker
        visible={calendarOpen}
        selectedDate={selectedDate}
        onSelect={handleDateSelect}
        onClose={() => setCalendarOpen(false)}
      />

    </>;
  return <QuickTimerDialog title={heading} close={close} source={source} saved={saved} busy={creating || saved}>{() => fields}</QuickTimerDialog>;
}
