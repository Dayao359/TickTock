import { useRef } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTranslation } from '@/shared/i18n';
import { ActionCard, type GlassItem } from '@/shared/components/ui/ActionCard';
import type { CountdownEvent } from '@/shared/types';
import { useUIStore } from '@/state/ui/useUIStore';
import { useColors, type TimerOrigin } from './TimerEditor';
import { displayDate, solarLabel } from '../labels';
import type { occurrence } from '../annualDate';
import CountdownArt from './CountdownArt';

interface CountdownCardProps {
  countdown: CountdownEvent;
  next: ReturnType<typeof occurrence>;
  onDelete: () => void;
  onEdit: (origin?: TimerOrigin) => void;
}

const actions: GlassItem<'edit' | 'delete'>[] = [
  { id: 'edit', title: '编辑', icon: 'pencil' },
  { id: 'delete', title: '删除', icon: 'trash', destructive: true },
];

export default function CountdownCard({ countdown, next, onEdit, onDelete }: CountdownCardProps) {
  const tr = useTranslation();
  const card = useRef<View>(null);
  const dark = useUIStore(s => s.isDark);
  const c = useColors();
  const { width, height, fontScale } = useWindowDimensions();
  const compact = width <= 330 || fontScale > 1.15;
  const { annual, title } = countdown;
  const kind = annual?.kind ?? 'countdown';
  const { days, day, time, years } = next;
  const accent = {
    countdown: dark ? '#68D99B' : '#108345',
    birthday: dark ? '#FF8CA5' : '#DC506E',
    anniversary: dark ? '#FFC672' : '#B57114',
  }[kind];
  let sub = solarLabel(day);
  if (annual) {
    const label = displayDate({ ...annual, year: kind === 'birthday' ? null : annual.year });
    sub = annual.lunar ? tr('农历{0}', label) : kind === 'birthday' ? tr('每年{0}', label) : label;
  }
  const details: string[] = [];
  if (annual?.lunar) details.push(solarLabel(day, false));
  if (years && years > 0) details.push(kind === 'birthday'
    ? tr('满 {0} 岁', years)
    : days === 0 ? tr('{0} 周年', years) : tr('即将迎来 {0} 周年', years));
  const description = details.join(' · ');
  const finite = Number.isFinite(days);
  const prefix = days < 0 ? tr('已过') : tr('还有');
  const edit = () => {
    if (!card.current) return onEdit();
    card.current.measureInWindow((x, y, w, h) => onEdit({ x: x + w / 2, y: y + h / 2 }));
  };
  const label = [title, sub, description, time, finite && days ? prefix + ' ' + Math.abs(days) + ' ' + tr('天') :
    finite ? tr('今天') : ''].filter(Boolean).join('，');
  return <ActionCard label={label} items={actions} onPress={edit}
    onAction={action => action === 'delete' ? onDelete() : edit()}>
    <View ref={card} collapsable={false} style={[s.card, { backgroundColor: c.paper, borderColor: c.line,
      minHeight: height <= 680 ? 97 : 106, paddingVertical: height <= 680 ? 11 : 15,
      paddingHorizontal: compact ? 12 : 16, gap: compact ? 9 : 12 }]}>
      <CountdownArt kind={kind} size={compact ? 43 : 53} />
      <View style={{ flex: 1, gap: 3, minWidth: 0 }}>
        <Text style={{ color: c.text, fontSize: compact ? 15 : 16, fontWeight: '700' }}>{title}</Text>
        <Text style={[s.small, { color: c.muted }]}>{sub}</Text>
        {(!!description || !!time) && <View style={s.meta}>
          {!!description && <Text style={[s.small, { color: c.text }]}>{description}</Text>}
          {!!time && <View style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}>
            <Ionicons name="notifications-outline" size={14} color={c.muted} />
            <Text style={[s.small, { color: c.text }]}>{time}</Text>
          </View>}
        </View>}
      </View>
      {finite && <View style={{ alignItems: 'flex-end', maxWidth: '32%' }}>
        {days === 0 ? <Text style={{ fontSize: 18, color: accent, fontWeight: '700' }}>{tr('今天')}</Text> : <>
          <Text style={[s.small, { color: c.muted }]}>{prefix}</Text>
          <Text style={{ color: accent, fontSize: Math.abs(days) > 999 ? 22 : 30, fontWeight: '700', fontVariant: ['tabular-nums'] }}
            numberOfLines={1} adjustsFontSizeToFit>{Math.abs(days)}<Text style={{ fontSize: 13, fontWeight: '500' }}> {tr('天')}</Text></Text>
        </>}
      </View>}
    </View>
  </ActionCard>;
}

const s = StyleSheet.create({
  card: { borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'center',
    elevation: 1, shadowOpacity: 0.06, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } },
  small: { fontSize: 12.5 },
  meta: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 5 },
});
