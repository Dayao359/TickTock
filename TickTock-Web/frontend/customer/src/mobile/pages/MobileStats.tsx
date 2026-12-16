import { useWorkspaceRefresh } from '../../realtime/workspace';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { DrawerIcon } from '../components/DrawerIcon';
import { DialIcon } from '../components/DialIcon';
import { tr } from '../language';
import { useWorkspace } from '../workspace';
import './stats.css';

type Point = { date: string; value: number };
type Distribution = Record<string, number>;
interface Stats {
  total: number;
  completed: number;
  minutes: number;
  rate: number;
  taskDays: Point[];
  focusDays: Point[];
  priorities: Distribution;
}

type StatsResponse = {
  tasks?: { total: number; completed: number; completionRate: number };
  focus?: { totalMinutes: number };
  charts?: {
    dailyCompletion?: { date: string; count: number }[];
    dailyFocus?: { date: string; minutes: number }[];
    priorityDistribution?: { priority: string; count: number }[];
  };
  totalTasks?: number;
  completedTasks?: number;
  totalFocusMinutes?: number;
  completionRate?: number;
  monthlyData?: number[];
  weeklyData?: number[];
  priorityDistribution?: Distribution;
};

const levels = [
  { key: 'high', label: '高', color: '#EF4444' },
  { key: 'medium', label: '中', color: '#F59E0B' },
  { key: 'low', label: '低', color: '#3B82F6' },
  { key: 'none', label: '无', color: '#9CA3AF' },
];

function normalize(data: StatsResponse): Stats {
  const charts = data.charts;
  const completion = charts?.dailyCompletion ?? [];
  let taskDays = completion.filter(item => item.date).map(item => ({ date: item.date, value: item.count }));
  if (!taskDays.length) {
    const counts = data.monthlyData ?? data.weeklyData ?? completion.map(item => item.count);
    const today = new Date();
    taskDays = counts.map((value, index) => {
      const date = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate() - counts.length + index + 1));
      return { date: date.toISOString().slice(0, 10), value };
    });
  }
  const priorities = { ...data.priorityDistribution };
  for (const item of charts?.priorityDistribution ?? []) priorities[item.priority.toLowerCase()] = item.count;
  return {
    total: data.tasks?.total ?? data.totalTasks ?? 0,
    completed: data.tasks?.completed ?? data.completedTasks ?? 0,
    minutes: data.focus?.totalMinutes ?? data.totalFocusMinutes ?? 0,
    rate: Math.round(data.tasks?.completionRate ?? data.completionRate ?? 0),
    taskDays,
    focusDays: charts?.dailyFocus?.map(item => ({ date: item.date, value: item.minutes })) ?? [],
    priorities,
  };
}

function Trend({ points, count, totalMinutes }: { points: Point[]; count: number; totalMinutes?: number }) {
  const chart = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(chart.current!);
    return () => observer.disconnect();
  }, []);
  const days = points.slice(-count);
  const maximum = Math.max(...days.map(day => day.value), 1);
  const focus = totalMinutes !== undefined;
  const empty = focus ? !days.some(day => day.value > 0) : !days.length;
  const labels = count === 7 ? days.length : Math.min(days.length, Math.max(1, Math.floor(width / 40)));
  const week = ['日', '一', '二', '三', '四', '五', '六'];
  return (
    <section className="report-trend" data-focus={focus}>
      <h2>{focus ? tr('⏱️ 专注时长趋势') : tr('📊 任务完成趋势')}</h2>
      <div ref={chart}>
        {empty ? (
          <div className="report-empty">
            {focus ? <DialIcon name="analytics-outline" size={36} /> : <DrawerIcon name="bar-chart-outline" size={36} />}
            <p>{focus ? tr('暂无专注记录') : tr('暂无数据')}</p>
          </div>
        ) : <>
          <div className="report-columns">
            {days.map(({ date, value }) => {
              const height = Math.max(focus ? 3 : 4, (focus ? 100 : 120) * value / maximum);
              return (
                <div key={date} title={date + ' · ' + value} aria-label={date + ' ' + value}>
                  {value > 0 && <span>{value}</span>}
                  <i style={{ height }} />
                </div>
              );
            })}
          </div>
          <div className="report-axis">
            {Array.from({ length: labels }, (_, index) => {
              const start = Math.floor(index * days.length / labels);
              const end = Math.floor((index + 1) * days.length / labels);
              const middle = Math.floor((start + end - 1) / 2);
              const date = new Date(days[middle].date + 'T00:00:00Z');
              const label = count === 7 ? tr(week[date.getUTCDay()]) : date.getUTCMonth() + 1 + '/' + date.getUTCDate();
              const shift = (end - start) % 2 === 0 ? -width / (2 * days.length) : 0;
              return <span key={days[middle].date} style={{ flex: end - start, left: shift }}>{label}</span>;
            })}
          </div>
          {focus && <div className="report-hours"><b>{(totalMinutes / 60).toFixed(1)}</b>{tr('总计（小时）')}</div>}
        </>}
      </div>
    </section>
  );
}

export default function MobileStats({ active = true }: { active?: boolean }) {
  const { client } = useWorkspace();
  const [count, setCount] = useState(7);
  const [stats, setStats] = useState<Stats | null>(null);
  const [reload, setReload] = useState(0);
  const [finished, setFinished] = useState(-1);

  useWorkspaceRefresh(['tasks', 'groups', 'focus-sessions'], () => setReload(n => n + 1), active);
  useEffect(() => {
    if (!active) return;
    const refresh = () => setReload(previous => previous + 1);
    window.addEventListener('ticktock:refresh-stats', refresh);
    window.addEventListener('ticktock:focus-history', refresh);
    let live = true;
    client.get('/stats?days=30', { silent: true })
      .then(response => {
        if (live && response.success && response.data) setStats(normalize(response.data));
      })
      .catch(() => { /* Keep the latest successful reading while the user is offline. */ })
      .finally(() => { if (live) setFinished(reload); });
    return () => {
      live = false;
      window.removeEventListener('ticktock:refresh-stats', refresh);
      window.removeEventListener('ticktock:focus-history', refresh);
    };
  }, [active, client, reload]);

  if (!stats) return (
    <div className="report-status">
      {finished !== reload ? <Loader2 size={32} className="animate-spin" /> : <>
        <p>{tr('暂时无法加载统计数据。')}</p>
        <button type="button" onClick={() => setReload(n => n + 1)}>{tr('重新加载')}</button>
      </>}
    </div>
  );

  const duration = stats.minutes >= 60 ? tr('{0}小时', (stats.minutes / 60).toFixed(1)) : tr('{0}分钟', stats.minutes);
  const cards = [
    { icon: 'albums-outline', label: '总任务数', value: stats.total, color: '#3B82F6' },
    { icon: 'checkmark-done-outline', label: '已完成', value: stats.completed, color: '#F59E0B' },
    { icon: 'timer-outline', label: '专注时长', value: duration, color: '#10B981' },
    { icon: 'trending-up-outline', label: '完成率', value: stats.rate + '%', color: '#8B5CF6' },
  ];
  const maxPriority = Math.max(1, ...levels.map(level => stats.priorities[level.key] ?? 0));

  return (
    <div className="report-screen">
      <div className="report-cards">
        {cards.map(card => <section key={card.icon}>
          <i style={{ color: card.color, background: card.color + '18' }}>
            {card.icon === 'timer-outline' ? <DrawerIcon name={card.icon} /> : <DialIcon name={card.icon} size={20} />}
          </i>
          <b>{card.value}</b>
          <span>{tr(card.label)}</span>
        </section>)}
      </div>
      <div aria-label={tr('统计范围')} className="report-switch">
        {[7, 30].map(n => (
          <button type="button" key={n} aria-pressed={count === n} onClick={() => setCount(n)}>
            {n === 7 ? tr('本周') : tr('本月')}
          </button>
        ))}
      </div>
      <Trend points={stats.taskDays} count={count} />
      <Trend points={stats.focusDays} count={count} totalMinutes={stats.minutes} />
      <section className="report-priorities">
        <h2>{tr('🎯 优先级分布')}</h2>
        {levels.map(level => {
          const value = stats.priorities[level.key] ?? 0;
          return (
            <div key={level.key}>
              <span>{tr(level.label)}</span>
              <div><i style={{ background: level.color, width: value / maxPriority * 100 + '%' }} /></div>
              <span>{value}</span>
            </div>
          );
        })}
      </section>
    </div>
  );
}
