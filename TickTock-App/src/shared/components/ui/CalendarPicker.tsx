import React, { useState, useMemo } from 'react';
import { View, Text, Pressable, useWindowDimensions } from 'react-native';
import { MotionModal as Modal } from './MotionWindow';
import Ionicons from '@expo/vector-icons/Ionicons';
import Animated, { FadeIn } from 'react-native-reanimated';
import { appLocale, useTranslation } from '@/shared/i18n';
import { dayInfo } from '@/shared/lib/workCalendar';
import { useUIStore } from '@/state/ui/useUIStore';

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

interface CalendarPickerProps {
  visible: boolean;
  selectedDate: string; // YYYY-MM-DD
  markedDates?: string[];
  onSelect: (date: string) => void;
  onClose: () => void;
}

function getDaysInMonth(year: number, month: number) {
  return new Date(year, month + 1, 0).getDate();
}

function getFirstDayOfWeek(year: number, month: number) {
  return new Date(year, month, 1).getDay();
}

function formatDate(y: number, m: number, d: number) {
  return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export default function CalendarPicker({
  visible,
  selectedDate,
  markedDates,
  onSelect,
  onClose,
}: CalendarPickerProps) {
  const tr = useTranslation();
  const dark = useUIStore(s => s.isDark);
  const { width, height } = useWindowDimensions();
  const ink = dark ? '#E5E7EB' : '#374151';
  const muted = dark ? '#A8B4C4' : '#64748B';
  const orange = dark ? '#FFBB77' : '#A64D0A';
  const green = dark ? '#78D9B1' : '#157759';
  const blue = dark ? '#9DBDFF' : '#255CC2';
  const paper = dark ? '#1B2028' : '#FFFFFF';
  const compact = height < 500;
  const diameter = compact ? 26 : 30;
  const marks = new Set(markedDates);
  const today = new Date();
  const todayStr = formatDate(today.getFullYear(), today.getMonth(), today.getDate());

  const initial = selectedDate ? new Date(selectedDate + 'T12:00:00') : today;
  const [viewYear, setViewYear] = useState(initial.getFullYear());
  const [viewMonth, setViewMonth] = useState(initial.getMonth());

  const calendarDays = useMemo(() => {
    const daysInMonth = getDaysInMonth(viewYear, viewMonth);
    const firstDay = getFirstDayOfWeek(viewYear, viewMonth);

    const prevMonthDays = getDaysInMonth(
      viewMonth === 0 ? viewYear - 1 : viewYear,
      viewMonth === 0 ? 11 : viewMonth - 1,
    );

    const days: { day: number; dateStr: string; isCurrentMonth: boolean }[] = [];

    // Previous month trailing days
    for (let i = firstDay - 1; i >= 0; i--) {
      const d = prevMonthDays - i;
      const m = viewMonth === 0 ? 11 : viewMonth - 1;
      const y = viewMonth === 0 ? viewYear - 1 : viewYear;
      days.push({ day: d, dateStr: formatDate(y, m, d), isCurrentMonth: false });
    }

    // Current month
    for (let d = 1; d <= daysInMonth; d++) {
      days.push({ day: d, dateStr: formatDate(viewYear, viewMonth, d), isCurrentMonth: true });
    }

    // Next month leading days
    const remaining = 42 - days.length;
    for (let d = 1; d <= remaining; d++) {
      const m = viewMonth === 11 ? 0 : viewMonth + 1;
      const y = viewMonth === 11 ? viewYear + 1 : viewYear;
      days.push({ day: d, dateStr: formatDate(y, m, d), isCurrentMonth: false });
    }

    return days;
  }, [viewYear, viewMonth]);

  const goToPrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear(viewYear - 1);
      setViewMonth(11);
    } else {
      setViewMonth(viewMonth - 1);
    }
  };

  const goToNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear(viewYear + 1);
      setViewMonth(0);
    } else {
      setViewMonth(viewMonth + 1);
    }
  };

  const formatMonth = new Intl.DateTimeFormat(appLocale(), { year: 'numeric', month: 'long' });
  // Android builds may lack zh-CN locale data even when the App is in Chinese.
  const monthLabel = (delta: number) => {
    const month = new Date(viewYear, viewMonth + delta, 1);
    return appLocale() === 'zh-CN' ? `${month.getFullYear()}年${month.getMonth()+1}月` : formatMonth.format(month);
  };
  const selected = dayInfo(selectedDate);
  const selectedLabel = selectedDate && Number.isFinite(initial.getTime())
    ? appLocale() === 'zh-CN'
      ? `${initial.getMonth()+1}月${initial.getDate()}日 周${WEEKDAYS[initial.getDay()]}`
      : new Intl.DateTimeFormat(appLocale(), { month:'short', day:'numeric', weekday:'short' }).format(initial)
    : '';
  const legend = { fontSize:12, color:muted };
  const dot = { width:5, height:5, borderRadius:3, backgroundColor:blue };
  const arrow = { width:44, height:compact ? 36 : 44 } as const;

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <Pressable
        accessible={false}
        className="flex-1 justify-center items-center"
        style={{ backgroundColor: 'rgba(0,0,0,0.2)' }}
        onPress={onClose}
      >
        <Pressable accessible={false} onPress={(e) => e.stopPropagation()}>
          <Animated.View
            entering={FadeIn.duration(200)}
            className="rounded-3xl"
            style={{
              width: Math.min(348, width - 24),
              paddingHorizontal: 13,
              paddingVertical: compact ? 4 : 12,
              backgroundColor: paper,
              shadowColor: '#000',
              shadowOffset: { width: 0, height: 8 },
              shadowOpacity: 0.12,
              shadowRadius: 30,
              elevation: 16,
            }}
          >
            {/* Header */}
            <View className="flex-row justify-between items-center">
              <Pressable accessibilityRole="button" accessibilityLabel={monthLabel(-1)}
                onPress={goToPrevMonth} style={arrow} className="items-center justify-center">
                <Ionicons name="chevron-back" size={20} color={ink} />
              </Pressable>
              <Text className="text-base font-bold" style={{ color: ink }}>{monthLabel(0)}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel={monthLabel(1)}
                onPress={goToNextMonth} style={arrow} className="items-center justify-center">
                <Ionicons name="chevron-forward" size={20} color={ink} />
              </Pressable>
            </View>

            {/* Weekday headers */}
            <View className="flex-row mb-1">
              {WEEKDAYS.map((d) => (
                <View key={d} className="flex-1 items-center py-1">
                  <Text className="text-xs" style={{ color: muted }}>{tr(d)}</Text>
                </View>
              ))}
            </View>

            {/* Day grid */}
            <View className="flex-row flex-wrap">
              {calendarDays.map((item, idx) => {
                const isSelected = item.dateStr === selectedDate;
                const isToday = item.dateStr === todayStr && !isSelected;
                const info = dayInfo(item.dateStr);
                const marked = marks.has(item.dateStr);
                const mark = info.makeup ? tr('班') : info.holiday ? tr('休') : '';
                const status = info.makeup ? tr('补班') : info.holiday ? tr(info.holiday) + ' ' + tr('放假') : '';
                const numberColor = !item.isCurrentMonth || !info.working ? muted : ink;

                return (
                  <Pressable
                    key={idx}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected }}
                    accessibilityLabel={[item.dateStr, status, marked && tr('后续日期')].filter(Boolean).join(' ')}
                    onPress={() => onSelect(item.dateStr)}
                    className="items-center justify-center"
                    style={{ width: '14.28%', height: compact ? 35 : 46 }}
                  >
                    <View
                      style={{ width:diameter, height:diameter }}
                      className={`rounded-full items-center justify-center ${
                        isSelected ? 'bg-blue-600' : isToday ? (dark ? 'bg-blue-950' : 'bg-blue-50') : ''
                      }`}
                    >
                      <Text
                        maxFontSizeMultiplier={1.3}
                        className={`text-sm ${isSelected || isToday ? 'font-bold' : ''}`}
                        style={{ color: isSelected ? '#FFFFFF' : isToday ? blue : numberColor,
                          opacity: !item.isCurrentMonth && !isSelected && !isToday ? 0.62 : 1 }}
                      >
                        {item.day}
                      </Text>
                    </View>
                    {!!mark && <Text maxFontSizeMultiplier={1.1} style={{
                      position:'absolute', top:0, right:0, fontSize:10, lineHeight:12, includeFontPadding:false,
                      color:info.makeup ? orange : green, fontWeight:'600', backgroundColor:paper, borderRadius:4,
                    }}>{mark}</Text>}
                    {marked && <View style={{ ...dot, position:'absolute', bottom:compact ? 0 : 1 }}/>}
                  </Pressable>
                );
              })}
            </View>

            {/* Footer */}
            <View style={{flexDirection:'row', alignItems:'center', justifyContent:'center', flexWrap:'wrap',
              columnGap:16, rowGap:4, marginVertical:compact ? 2 : 10}}>
              <Text style={legend}><Text style={{color:orange,fontWeight:'600'}}>{tr('班')}</Text> {tr('补班')}</Text>
              <Text style={legend}><Text style={{color:green,fontWeight:'600'}}>{tr('休')}</Text> {tr('放假')}</Text>
              {!!marks.size && <View style={{flexDirection:'row',alignItems:'center',gap:5}}>
                <View style={dot}/><Text style={legend}>{tr('后续日期')}</Text>
              </View>}
            </View>
            <View className="flex-row items-center" style={{paddingLeft:8}}>
              <Text style={{flex:1,color:muted,fontSize:13}}>
                {selectedLabel}
                {selected.makeup ? ' · '+tr('补班') : selected.holiday ? ' · '+tr(selected.holiday) : ''}
              </Text>
              <Pressable accessibilityRole="button" onPress={onClose} className="px-4 justify-center rounded-xl"
                style={{minHeight:compact ? 36 : 44}}>
                <Text style={{ color: muted }}>{tr("取消")}</Text>
              </Pressable>
            </View>
          </Animated.View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
