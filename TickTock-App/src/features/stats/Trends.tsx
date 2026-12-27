import { useState } from 'react';
import Animated from 'react-native-reanimated';
import { View, Pressable, Text } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import Svg, { Circle, Polyline, Polygon, Defs, LinearGradient, Stop } from 'react-native-svg';
import { useTranslation } from '@/shared/i18n';
import { useWorkspaceStore } from '@/state/workspace/useWorkspaceStore';
import { weekday, type Range, type Report } from './analysis';
import {
  Heading,
  Metrics,
  Note,
  Panel,
  short,
  dayNames,
  duration,
  pct,
  ui,
  useDataTransition,
  usePalette,
} from './components';

type Page = 'home' | 'tasks' | 'focus';
export function Trends({
  report: r,
  range,
  page,
  open,
}: {
  report: Report;
  range: Range;
  page: Page;
  open: (page: Page) => void;
}) {
  const tr = useTranslation(),
    c = usePalette();
  const [slot, setSlot] = useState<{ range: Range; index: number }>();
  const transition = useDataTransition(range);
  const groups = useWorkspaceStore((s) => s.groups),
    defaultName = useWorkspaceStore((s) => s.defaultListName);
  const home = page === 'home',
    focus = page === 'focus';
  const rows = r.buckets;
  const maxTasks = Math.max(1, ...rows.map((b) => b.done)),
    maxTime = Math.max(1, ...rows.map((b) => b.seconds));
  const selected = slot?.range === range ? slot.index : rows.length - 1,
    point = rows[selected];
  const caption = point.hours
    ? point.hours.map((x) => String(x).padStart(2, '0') + ':00').join(' – ')
    : short(point.from) + (point.to !== point.from ? ' – ' + short(point.to) : '');
  const times = ['早晨', '上午', '中午', '下午', '傍晚', '晚上'];
  const labels = dayNames();
  const color = focus ? c.focus : c.task;
  const xy = rows.map((row, i) => ({
    x: ((i + 0.5) * 240) / rows.length,
    y: 44 - (row.seconds / maxTime) * 38,
  }));
  const points = xy.map((p) => p.x + ',' + p.y).join(' ');
  const graph = (
    <Animated.View style={[{ flex: 1 }, transition]}>
      {home && (
        <View pointerEvents="none" style={{ position: 'absolute', top: 54, left: 0, right: 0 }}>
          <Svg width="100%" height={49} viewBox="0 0 240 49" preserveAspectRatio="none">
            <Defs>
              <LinearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={c.focus} stopOpacity={0.22} />
                <Stop offset="1" stopColor={c.focus} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <Polygon
              fill="url(#fade)"
              points={xy[0].x + ',49 ' + points + ' ' + xy[xy.length - 1].x + ',49'}
            />
            <Polyline
              points={points}
              fill="none"
              stroke={c.focus}
              strokeWidth={2.2}
              strokeLinejoin="round"
            />
            {xy.map(({ x, y }, i) => (
              <Circle
                key={i}
                cx={x}
                cy={y}
                r={i === selected ? 3.6 : 2}
                fill={i === selected ? c.focus : c.paper}
                stroke={c.focus}
                strokeWidth={1.5}
              />
            ))}
          </Svg>
        </View>
      )}
      <View style={{ flexDirection: 'row' }}>
        {rows.map((b, i) => {
          const label = b.hours
            ? tr(times[i])
            : b.from === b.to
              ? labels[weekday(b.from)]
              : short(b.from);
          const h = focus ? b.seconds / maxTime : b.done / maxTasks;
          return (
            <Pressable
              key={i}
              accessibilityRole="button"
              accessibilityState={{ selected: selected === i }}
              onPress={() => setSlot({ range, index: i })}
              style={{
                flex: 1,
                alignItems: 'center',
                backgroundColor: selected === i ? color + '0D' : 'transparent',
                borderRadius: 8,
              }}
            >
              {!home && (
                <Text adjustsFontSizeToFit numberOfLines={1} style={{ fontSize: 11, color: c.dim }}>
                  {focus ? duration(b.seconds) : b.done}
                </Text>
              )}
              <View
                style={{
                  height: home ? 50 : 96,
                  justifyContent: 'flex-end',
                  width: '100%',
                  alignItems: 'center',
                }}
              >
                <View
                  style={{
                    height: h * (home ? 44 : 88),
                    backgroundColor: color,
                    opacity: selected === i ? 1 : 0.65,
                    borderRadius: 4,
                    width: '46%',
                    maxWidth: 20,
                  }}
                />
              </View>
              <Text
                adjustsFontSizeToFit
                numberOfLines={1}
                style={{
                  fontSize: 11,
                  color: selected === i ? color : c.dim,
                  marginTop: home ? 56 : 7,
                }}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </Animated.View>
  );
  const count = tr('{0} 项', point.done);
  const link = (
    target: 'tasks' | 'focus',
    title: string,
    value: string,
    sub: string,
    tone: string,
  ) => (
    <Pressable style={{ flex: 1 }} onPress={() => open(target)}>
      <Panel style={{ gap: 6, paddingHorizontal: 11 }}>
        <View style={ui.row}>
          <Ionicons
            name={target === 'tasks' ? 'checkbox-outline' : 'timer-outline'}
            size={17}
            color={tone}
          />
          <Heading>{title}</Heading>
          <View style={{ flex: 1 }} />
          <Ionicons name="chevron-forward" color={c.dim} size={14} />
        </View>
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          style={{ fontSize: 18, fontWeight: '700', color: tone }}
        >
          {value}
        </Text>
        <Note>{sub}</Note>
      </Panel>
    </Pressable>
  );
  const average = r.count ? duration(Math.round(r.seconds / r.count)) : '—';
  const missing = r.unknownTime > 0 && (
    <Note>{tr('{0} 项旧任务缺少完成时间，仅计入总数', r.unknownTime)}</Note>
  );
  if (home)
    return (
      <>
        <Panel style={{ gap: 9 }}>
          <View style={ui.spread}>
            <Heading>{tr('效率趋势')}</Heading>
            <Note>{caption}</Note>
          </View>
          <View style={ui.row}>
            <View style={{ width: 74, height: 106, justifyContent: 'space-around' }}>
              {[
                [tr('完成任务'), count, c.task],
                [tr('专注时长'), duration(point.seconds), c.focus],
              ].map(([name, v, col]) => (
                <View key={name}>
                  <Note>{name}</Note>
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    style={{ color: col, fontWeight: '700', fontSize: 16 }}
                  >
                    {v}
                  </Text>
                </View>
              ))}
            </View>
            {graph}
          </View>
          {missing}
        </Panel>
        <View style={[ui.row, { gap: 10, alignItems: 'stretch' }]}>
          {link(
            'tasks',
            tr('任务分析'),
            pct(r.completion) + ' ' + tr('完成率'),
            tr('还有 {0} 项未完成', r.todo),
            c.task,
          )}
          {link(
            'focus',
            tr('专注分析'),
            tr('{0} 次专注', r.count),
            tr('平均每次 {0}', average),
            c.focus,
          )}
        </View>
      </>
    );
  const entries = Array.from(focus ? r.effort : r.groups).sort((a, b) => b[1] - a[1]);
  const dist = (
    key: string,
    name: string,
    value: number,
    max: number,
    tone: string,
    amount: string,
  ) => (
    <View style={ui.row} key={key}>
      <Text numberOfLines={1} style={{ color: c.ink, flex: 1, fontSize: 13 }}>
        {name}
      </Text>
      <View style={{ backgroundColor: c.quiet, borderRadius: 4, height: 7, flex: 0.9 }}>
        <View
          style={{
            borderRadius: 4,
            height: 7,
            backgroundColor: tone,
            width: ((100 * value) / max + '%') as `${number}%`,
          }}
        />
      </View>
      <Text style={{ color: c.ink, minWidth: 58, textAlign: 'right', fontSize: 12 }}>{amount}</Text>
    </View>
  );
  return (
    <>
      <Panel style={{ gap: 13 }}>
        <Metrics
          range={range}
          items={
            focus
              ? [
                  [r.count, tr('专注次数')],
                  [duration(r.seconds), tr('专注时长'), color],
                  [average, tr('平均每次')],
                ]
              : [
                  [r.done, tr('已完成')],
                  [pct(r.completion), tr('任务完成率'), color],
                  [r.todo, tr('未完成')],
                ]
          }
        />
        <View style={ui.spread}>
          <Heading>{tr(focus ? '专注时长' : '完成趋势')}</Heading>
          <Note>
            {caption} · {focus ? duration(point.seconds) : count}
          </Note>
        </View>
        <View style={{ flexDirection: 'row' }}>{graph}</View>
        {!focus && missing}
      </Panel>
      <Panel style={{ gap: 15 }}>
        <Heading>{tr(focus ? '任务投入时长' : '清单完成量')}</Heading>
        {!entries.length && <Note>{tr('暂无数据')}</Note>}
        {entries.map(([id, n]) =>
          dist(
            id,
            focus
              ? id
                ? (r.names.get(id) ?? tr('已删除任务'))
                : tr('未关联任务')
              : groups.find((g) => g.id === id)?.label || defaultName || tr('默认清单'),
            n,
            entries[0][1],
            color,
            focus ? duration(n) : tr('{0} 项', n),
          ),
        )}
      </Panel>
      {!focus && (
        <Panel style={{ gap: 14 }}>
          <Heading>{tr('优先级分布')}</Heading>
          {Object.entries(r.priority).map(([key, n], i) =>
            dist(
              key,
              tr(['高', '中', '低', '无'][i]),
              n,
              Math.max(1, ...Object.values(r.priority)),
              ['#e45b54', '#df9b2d', c.task, c.dim][i],
              String(n),
            ),
          )}
        </Panel>
      )}
    </>
  );
}
