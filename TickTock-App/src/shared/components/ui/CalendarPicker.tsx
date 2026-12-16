import React, { useState, useMemo } from 'react';
import { View, Text, Pressable, useWindowDimensions } from 'react-native';
import { MotionModal as Modal } from './MotionWindow';
import Ionicons from '@expo/vector-icons/Ionicons';
import Animated, { FadeIn } from 'react-native-reanimated';
import { appLocale, useTranslation } from '@/shared/i18n';
import { useUIStore } from '@/state/ui/useUIStore';

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

interface CalendarPickerProps {
  visible: boolean;
  selectedDate: string; // YYYY-MM-DD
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
  onSelect,
  onClose,
}: CalendarPickerProps) {
  const tr = useTranslation();
  const dark = useUIStore(s => s.isDark);
  const { width } = useWindowDimensions();
  const ink = dark ? '#E5E7EB' : '#374151';
  const muted = dark ? '#A8B4C4' : '#64748B';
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

  const handleSelect = (dateStr: string) => {
    onSelect(dateStr);
  };

  const monthLabel = new Intl.DateTimeFormat(appLocale(), { year: 'numeric', month: 'long' }).format(new Date(viewYear, viewMonth, 1));

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <Pressable
        className="flex-1 justify-center items-center"
        style={{ backgroundColor: 'rgba(0,0,0,0.2)' }}
        onPress={onClose}
      >
        <Pressable onPress={(e) => e.stopPropagation()}>
          <Animated.View
            entering={FadeIn.duration(200)}
            className="bg-white rounded-3xl p-5"
            style={{
              width: Math.min(320, width - 32),
              backgroundColor: dark ? '#1B2028' : '#FFFFFF',
              shadowColor: '#000',
              shadowOffset: { width: 0, height: 8 },
              shadowOpacity: 0.12,
              shadowRadius: 30,
              elevation: 16,
            }}
          >
            {/* Header */}
            <View className="flex-row justify-between items-center mb-4">
              <Pressable onPress={goToPrevMonth} className="p-1">
                <Ionicons name="chevron-back" size={20} color={ink} />
              </Pressable>
              <Text className="text-base font-bold" style={{ color: ink }}>{monthLabel}</Text>
              <Pressable onPress={goToNextMonth} className="p-1">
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

                return (
                  <Pressable
                    key={idx}
                    onPress={() => handleSelect(item.dateStr)}
                    className="items-center justify-center"
                    style={{ width: '14.28%', height: 40 }}
                  >
                    <View
                      className={`w-9 h-9 rounded-full items-center justify-center ${
                        isSelected ? 'bg-blue-600' : isToday ? (dark ? 'bg-blue-950' : 'bg-blue-50') : ''
                      }`}
                    >
                      <Text
                        className={`text-sm ${isSelected || isToday ? 'font-bold' : ''}`}
                        style={{ color: isSelected ? '#FFFFFF' : isToday ? (dark ? '#93B4FF' : '#2563EB') : item.isCurrentMonth ? ink : muted }}
                      >
                        {item.day}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>

            {/* Footer */}
            <View className="flex-row justify-end mt-3">
              <Pressable onPress={onClose} className="px-4 py-2 rounded-xl">
                <Text style={{ color: muted }}>{tr("取消")}</Text>
              </Pressable>
            </View>
          </Animated.View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
