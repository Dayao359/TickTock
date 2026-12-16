import { useTranslation } from '@/shared/i18n';
import { ActionCard, type GlassItem } from '@/shared/components/ui/ActionCard';
import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { CountdownEvent } from '@/shared/types';
import { useUIStore } from '@/state/ui/useUIStore';
import { countdownDate } from '../countdownDate';
import type { TimerOrigin } from './TimerEditor';

interface CountdownCardProps {
  countdown: CountdownEvent;
  onDelete: () => void;
  onEdit: (origin?: TimerOrigin) => void;
}

const actions: GlassItem<'edit' | 'delete'>[] = [
  { id: 'edit', title: '编辑', icon: 'pencil' },
  { id: 'delete', title: '删除', icon: 'trash', destructive: true },
];

function calcTimeLeft(targetDate: string) {
  const diff = new Date(targetDate).getTime() - Date.now();
  if (diff <= 0) return null;
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
  const mins = Math.floor((diff / (1000 * 60)) % 60);
  const secs = Math.floor((diff / 1000) % 60);
  return { days, hours, mins, secs };
}

export default function CountdownCard({ countdown, onEdit, onDelete }: CountdownCardProps) {
  const tr = useTranslation();
  const card = useRef<View>(null);
  const [timeLeft, setTimeLeft] = useState(() => calcTimeLeft(countdown.targetDate));
  const isDark = useUIStore((s) => s.isDark);

  useEffect(() => {
    const interval = setInterval(() => {
      setTimeLeft(calcTimeLeft(countdown.targetDate));
    }, 1000);
    return () => clearInterval(interval);
  }, [countdown.targetDate]);

  const color = countdown.color || '#5B5FEF';
  const { day, time } = countdownDate(countdown.targetDate);

  return (
    <ActionCard label={countdown.title} items={actions} onAction={action => {
      if (action === 'delete') return onDelete();
      if (!card.current) return onEdit();
      card.current.measureInWindow((x, y, w, h) => onEdit({ x: x + w / 2, y: y + h / 2 }));
    }}>
    <View ref={card} collapsable={false} style={{ borderRadius: 17, borderWidth: StyleSheet.hairlineWidth, borderColor: isDark ? '#394942' : '#DCE5E1',
      backgroundColor: isDark ? '#1F2937' : '#FFF', padding: 16, gap: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: color, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="hourglass-outline" size={24} color="#fff" />
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={{ fontWeight: '600', fontSize: 17, color: isDark ? '#F1F5F4' : '#20332F' }}>{countdown.title}</Text>
          <Text style={{ color: isDark ? '#B2C2BB' : '#5B6B67' }}>{time ? `${day} · ${time} ${tr('响铃')}` : day}</Text>
        </View>

      </View>
      {timeLeft ? <View style={{ flexDirection: 'row', backgroundColor: isDark ? '#293933' : '#F0F5F3', borderRadius: 12, paddingVertical: 8 }}>
        <TimeUnit value={timeLeft.days} label={tr("天")} color={color} isDark={isDark} />
        <TimeUnit value={timeLeft.hours} label={tr("时")} color={color} isDark={isDark} />
        <TimeUnit value={timeLeft.mins} label={tr("分")} color={color} isDark={isDark} />
        <TimeUnit value={timeLeft.secs} label={tr("秒")} color={color} isDark={isDark} />
      </View> : <Text style={{ color }}>{tr("已到达")}</Text>}
    </View>
    </ActionCard>
  );
}

function TimeUnit({
  value,
  label,
  color,
  isDark,
}: {
  value: number;
  label: string;
  color: string;
  isDark: boolean;
}) {
  return (
    <View className="items-center flex-1">
      <Text className="text-2xl font-bold" style={{ color, fontVariant: ['tabular-nums'] }}>
        {String(value).padStart(2, '0')}
      </Text>
      <Text
        className="text-xs font-medium mt-0.5"
        style={{ color: isDark ? '#6B7280' : '#9CA3AF' }}
      >
        {label}
      </Text>
    </View>
  );
}
