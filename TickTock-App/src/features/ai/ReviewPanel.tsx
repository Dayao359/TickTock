import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useUIStore } from '@/state/ui/useUIStore';
import { ActionRow } from '@/shared/components/ui/ActionRow';
import { countdownDate, localDay } from '../countdown/countdownDate';
import { operations, type Draft } from './commands';
import { assignment, counts, draftTitle, type Entry, type Review } from './review';

const purple = '#6752c5';
const icons = {
  task: 'checkbox-outline', focus: 'timer-outline', list: 'list-outline', habit: 'calendar-outline',
  countdown: 'hourglass-outline', blocked: 'ban-outline',
} as const;
const light = { task: '#2563eb', focus: '#c94c06', list: purple, habit: '#00856f', countdown: '#078347', blocked: '#b42329' };
const night = { task: '#93b8ff', focus: '#ffac72', list: '#c4b5fd', habit: '#64d3be', countdown: '#72e4a7', blocked: '#ffa5a5' };
function usePalette() {
  const dark = useUIStore(s => s.isDark);
  return {
    ink: dark ? '#f3f4f6' : '#1f2937', sub: dark ? '#b6c2d2' : '#5d697c',
    bg: dark ? '#111827' : '#f3f4f6', soft: dark ? '#374151' : '#edf0f4',
    line: dark ? '#3b4757' : '#e8ecf1', warn: dark ? '#fdc06f' : '#a55c07',
    colors: dark ? night : light,
  };
}

export function ReviewHeader({ index, total, busy, back, skip }: {
  index: number; total: number; busy: boolean; back: () => void; skip: () => void;
}) {
  const c = usePalette();
  const arrow = (left: boolean) => (
    <Pressable accessibilityRole="button" accessibilityLabel={left ? '返回总览' : '跳过当前项'}
      disabled={busy} onPress={left ? back : skip} style={[s.touch, { opacity: busy ? 0.45 : 1 }]}>
      <View style={[s.circle, { backgroundColor: c.soft }]}>
        <Ionicons name={left ? 'arrow-back' : 'arrow-forward'} size={20} color={c.ink} />
      </View>
    </Pressable>
  );
  return <View style={[s.strip, { borderColor: c.line }]}>
    {arrow(true)}
    <Text style={{ color: c.sub, fontWeight: '500' }}>第 {index + 1} / {total} 项</Text>
    {arrow(false)}
  </View>;
}

function dayLabel(date: string) {
  if (!date) return '';
  const day = countdownDate(date).day;
  const d = new Date();
  if (day === localDay(d)) return '今天';
  d.setDate(d.getDate() + 1);
  if (day === localDay(d)) return '明天';
  d.setDate(d.getDate() + 1);
  if (day === localDay(d)) return '后天';
  return day;
}
function details(draft: Draft, row: Entry, review: Review) {
  const result = row.result;
  switch (draft.kind) {
    case 'task': {
      const parent = 'draft' in row.item && row.item.dependsOn !== undefined ? review.rows[row.item.dependsOn] : undefined;
      const group = parent && (result ? parent.result?.groupId && parent.result.groupId === result.groupId : true)
        ? parent.result?.title || ('draft' in parent.item ? draftTitle(parent.item.draft) : '') : '';
      const date = [dayLabel(result?.date ?? draft.date), result?.time ?? draft.time].filter(Boolean).join(' ');
      return ['任务', date, group].filter(Boolean).join(' · ');
    }
    case 'list': return '新建清单';
    case 'focus': {
      const { work, short, long, rounds } = draft.changes;
      return [work && '专注 ' + work + ' 分钟', short && '短休 ' + short + ' 分钟',
        long && '长休 ' + long + ' 分钟', rounds && '每 ' + rounds + ' 轮长休'].filter(Boolean).join(' · ');
    }
    case 'habit': return '打卡 · ' + (draft.weekly ? '每周 ' + draft.count + ' 天' : '每天 ' + draft.count + ' 次');
    case 'countdown': return ['倒计时', dayLabel(draft.date), countdownDate(draft.date).time].filter(Boolean).join(' · ');
  }
}

function ReviewRow({ review, index, onOpen }: { review: Review; index: number; onOpen: (index: number) => void }) {
  const c = usePalette();
  const row = review.rows[index];
  const item = row.item;
  const draft = row.result?.draft ?? ('draft' in item ? item.draft : undefined);
  const kind = draft?.kind ?? 'blocked';
  const color = c.colors[kind];
  const interactive = row.state === 'pending' || row.state === 'skip';
  const title = row.result?.title || ('title' in item ? item.title : draftTitle(item.draft) || operations[item.draft.kind]);
  const subtitle = 'blocked' in item ? item.blocked : details(draft!, row, review);
  const missing = 'draft' in item && item.missing;
  const hint = assignment(review, index).requireGroup ? '待选清单' : missing === 'date' ? '待补日期'
    : missing === 'name' ? '待补名称' : missing === 'amount' ? '待补数量' : '';
  return <Pressable disabled={!interactive} onPress={() => onOpen(index)} accessibilityRole={interactive ? 'button' : 'text'}
    style={[s.row, { borderColor: c.line, borderTopWidth: index ? StyleSheet.hairlineWidth : 0 }]}>
    <View style={[s.tag, { backgroundColor: color + '19' }]}><Ionicons name={icons[kind]} color={color} size={19} /></View>
    <View style={{ flex: 1, gap: 3 }}>
      <Text style={{ color: c.ink, fontSize: 15, fontWeight: '500' }}>{title}</Text>
      <Text style={{ color: c.sub, fontSize: 12.5, lineHeight: 18 }}>{subtitle}</Text>
    </View>
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      {row.state === 'saved' ? <>
        <Ionicons name="checkmark" size={16} color={c.colors.countdown} />
        <Text style={{ color: c.colors.countdown, fontSize: 12 }}> 已保存</Text>
      </> : row.state === 'skip' ? <Text style={{ color: c.sub, fontSize: 12 }}>已跳过</Text>
        : !!hint && <Text style={{ color: c.warn, fontSize: 12 }}>{hint}</Text>}
      {interactive && <Ionicons name="chevron-forward" size={16} color={c.sub} />}
    </View>
  </Pressable>;
}

export function ReviewPanel({ review, onClose, onOpen }: {
  review: Review; onClose: () => void; onOpen: (index: number) => void;
}) {
  const c = usePalette();
  const n = counts(review);
  const result = review.page === 'result';
  const heading = result ? n.saved ? '已保存 ' + n.saved + ' 项' : '未保存任何操作'
    : n.saved || n.skip ? '还有 ' + n.pending + ' 项待确认' : '已拆分 ' + review.rows.length + ' 项';
  if (review.page === 'exit') return <View style={{ gap: 12, paddingVertical: 6 }}>
    <Text accessibilityRole="header" style={[s.title, { color: c.ink }]}>结束本次确认？</Text>
    <Text style={{ color: c.sub, lineHeight: 22 }}>
      {n.saved > 0 && '已保存的 ' + n.saved + ' 项会保留。'}将放弃 {n.pending + n.skip} 项未保存的内容。
    </Text>
  </View>;
  return <>
    <View style={s.head}>
      <Ionicons name={result && n.saved ? 'checkmark-circle-outline' : 'sparkles'} size={21}
        color={result && n.saved ? c.colors.countdown : c.colors.list} />
      <Text accessibilityRole="header" style={[s.title, { color: c.ink, flex: 1 }]}>{heading}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="关闭" onPress={onClose} style={s.touch}>
        <Ionicons name="close" color={c.sub} size={22} />
      </Pressable>
    </View>
    {result ? <Text style={{ color: c.sub, marginBottom: 10 }}>
      {[n.skip && '跳过 ' + n.skip + ' 项', n.blocked && '不支持 ' + n.blocked + ' 项'].filter(Boolean).join(' · ') || '全部确认完成'}
    </Text> : <Text style={[s.source, { color: c.sub, backgroundColor: c.bg }]}>{review.source}</Text>}
    {review.rows.map((_, i) => <ReviewRow key={i} index={i} review={review} onOpen={onOpen} />)}
  </>;
}

export function ReviewActions({ review, onClose, onDiscard, onEdit, onNext }: {
  review: Review; onClose: () => void; onDiscard: () => void; onEdit: () => void; onNext: () => void;
}) {
  const n = counts(review);
  const style = { marginTop: 14 };
  if (review.page === 'exit') return <ActionRow style={style} danger
    secondary={{ label: '继续确认', onPress: onClose }} primary={{ label: '放弃剩余项', onPress: onDiscard }} />;
  if (review.page === 'result') return <ActionRow style={style} color={purple}
    secondary={n.skip ? { label: '处理跳过项', onPress: onNext } : undefined}
    primary={{ label: '完成', onPress: onDiscard }} />;
  return <ActionRow style={style} color={purple}
    secondary={n.saved ? { label: '结束处理', onPress: onClose } : { label: '修改指令', onPress: onEdit }}
    primary={{ label: n.pending ? n.saved || n.skip ? '继续确认' : '开始确认' : '查看结果', onPress: onNext }} />;
}

const s = StyleSheet.create({
  strip: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    marginTop: -5, paddingBottom: 6, borderBottomWidth: StyleSheet.hairlineWidth, marginBottom: 12 },
  touch: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  circle: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, marginRight: -6 },
  title: { fontWeight: '600', fontSize: 18 },
  source: { borderRadius: 14, marginTop: 6, marginBottom: 7, padding: 12, lineHeight: 21 },
  row: { minHeight: 59, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, paddingHorizontal: 2 },
  tag: { width: 35, height: 35, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
});
