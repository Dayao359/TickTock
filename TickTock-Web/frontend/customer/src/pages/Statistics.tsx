import { useWorkspaceRefresh } from '../realtime/workspace';
import { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { BarChart3, CheckCircle2, Clock, Target, Loader2, TrendingUp } from 'lucide-react';
import { useWorkspace } from '../mobile/workspace';

interface StatsData {
  tasks: {
    total: number;
    completed: number;
    deleted: number;
    completionRate: number;
    today: { total: number; completed: number };
  };
  focus: {
    totalMinutes: number;
    totalSessions: number;
    weekMinutes: number;
    weekSessions: number;
    todayMinutes: number;
    todaySessions: number;
  };
  charts: {
    dailyCompletion: { date: string; count: number }[];
    weeklyCompletion: { week: string; count: number }[];
    dailyFocus: { date: string; minutes: number }[];
    priorityDistribution: { priority: string; count: number }[];
  };
}

const PRIORITY_COLORS: Record<string, string> = {
  HIGH: '#ef4444',
  MEDIUM: '#f59e0b',
  LOW: '#3b82f6',
  NONE: '#9ca3af',
};

const PRIORITY_LABELS: Record<string, string> = {
  HIGH: '高',
  MEDIUM: '中',
  LOW: '低',
  NONE: '无',
};

function formatMinutes(min: number) {
  if (min < 60) return `${min} 分钟`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m > 0 ? `${h} 小时 ${m} 分钟` : `${h} 小时`;
}

function StatCard({
  icon: Icon,
  label,
  value,
  sub,
  color,
}: {
  icon: any;
  label: string;
  value: string | number;
  sub?: string;
  color: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="bg-surface rounded-2xl p-5 shadow-sm border border-gray-100"
    >
      <div className="flex items-center gap-3 mb-3">
        <div className={`p-2 rounded-xl ${color}`}>
          <Icon className="w-5 h-5" />
        </div>
        <span className="text-sm text-gray-500">{label}</span>
      </div>
      <p className="text-2xl font-bold text-gray-800">{value}</p>
      {sub && <p className="text-xs text-gray-400 mt-1">{sub}</p>}
    </motion.div>
  );
}

export default function Statistics() {
  const { client: apiClient } = useWorkspace();
  const [stats, setStats] = useState<StatsData | null>(null);
  const [loading, setLoading] = useState(true);

  const [revision, setRevision] = useState(0);
  useWorkspaceRefresh(['tasks', 'groups', 'focus-sessions'], () => setRevision(n => n + 1));
  useEffect(() => {
    let active = true;
    apiClient.get('/stats', { silent: revision > 0 })
      .then(res => { if (active && res.success) setStats(res.data); })
      .catch(() => { /* Keep the last successful results. */ })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [apiClient, revision]);

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center bg-surface">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!stats) {
    return <div className="h-full flex items-center justify-center bg-surface text-gray-400">加载统计数据失败</div>;
  }

  const dailyCompletionForChart = stats.charts.dailyCompletion.map((d) => ({
    ...d,
    label: d.date.slice(5),
  }));

  const dailyFocusForChart = stats.charts.dailyFocus.map((d) => ({
    ...d,
    label: d.date.slice(5),
  }));

  const pieData = stats.charts.priorityDistribution.filter((p) => p.count > 0);

  return (
    <div className="h-full overflow-y-auto bg-surface">
      <div className="max-w-5xl mx-auto px-6 py-8 space-y-8">
        <motion.h1
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-2xl font-bold text-gray-800"
        >
          数据统计
        </motion.h1>

        {/* 概览卡片 */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            icon={Target}
            label="任务总数"
            value={stats.tasks.total}
            sub={`已完成 ${stats.tasks.completed} · 回收站 ${stats.tasks.deleted}`}
            color="bg-primary/10 text-primary"
          />
          <StatCard
            icon={CheckCircle2}
            label="完成率"
            value={`${stats.tasks.completionRate}%`}
            sub={`今日 ${stats.tasks.today.completed}/${stats.tasks.today.total}`}
            color="bg-green-50 text-green-600"
          />
          <StatCard
            icon={Clock}
            label="本周专注"
            value={formatMinutes(stats.focus.weekMinutes)}
            sub={`${stats.focus.weekSessions} 次专注`}
            color="bg-blue-50 text-blue-600"
          />
          <StatCard
            icon={TrendingUp}
            label="累计专注"
            value={formatMinutes(stats.focus.totalMinutes)}
            sub={`共 ${stats.focus.totalSessions} 次`}
            color="bg-purple-50 text-purple-600"
          />
        </div>

        {/* 图表区域 */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* 近 7 天任务完成 */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="bg-surface rounded-2xl p-6 shadow-sm border border-gray-100"
          >
            <h3 className="text-base font-semibold text-gray-700 mb-4">近 7 天任务完成</h3>
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={dailyCompletionForChart}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                <XAxis dataKey="label" fontSize={12} tickLine={false} />
                <YAxis fontSize={12} tickLine={false} allowDecimals={false} />
                <Tooltip
                  contentStyle={{ borderRadius: '12px', border: '1px solid #e5e7eb' }}
                  formatter={(value: number) => [`${value} 个`, '完成']}
                />
                <Bar dataKey="count" fill="#5B5FEF" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </motion.div>

          {/* 近 7 天专注时长 */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.15 }}
            className="bg-surface rounded-2xl p-6 shadow-sm border border-gray-100"
          >
            <h3 className="text-base font-semibold text-gray-700 mb-4">近 7 天专注时长</h3>
            <ResponsiveContainer width="100%" height={220}>
              <LineChart data={dailyFocusForChart}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                <XAxis dataKey="label" fontSize={12} tickLine={false} />
                <YAxis fontSize={12} tickLine={false} unit=" 分" allowDecimals={false} />
                <Tooltip
                  contentStyle={{ borderRadius: '12px', border: '1px solid #e5e7eb' }}
                  formatter={(value: number) => [`${value} 分钟`, '专注']}
                />
                <Line type="monotone" dataKey="minutes" stroke="#3b82f6" strokeWidth={2} dot={{ r: 4 }} />
              </LineChart>
            </ResponsiveContainer>
          </motion.div>

          {/* 每周任务完成趋势 */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 }}
            className="bg-surface rounded-2xl p-6 shadow-sm border border-gray-100"
          >
            <h3 className="text-base font-semibold text-gray-700 mb-4">近 4 周任务完成</h3>
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={stats.charts.weeklyCompletion}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                <XAxis dataKey="week" fontSize={11} tickLine={false} />
                <YAxis fontSize={12} tickLine={false} allowDecimals={false} />
                <Tooltip
                  contentStyle={{ borderRadius: '12px', border: '1px solid #e5e7eb' }}
                  formatter={(value: number) => [`${value} 个`, '完成']}
                />
                <Bar dataKey="count" fill="#10b981" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </motion.div>

          {/* 优先级分布 */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.25 }}
            className="bg-surface rounded-2xl p-6 shadow-sm border border-gray-100"
          >
            <h3 className="text-base font-semibold text-gray-700 mb-4">任务优先级分布</h3>
            {pieData.length > 0 ? (
              <div className="flex items-center">
                <ResponsiveContainer width="60%" height={220}>
                  <PieChart>
                    <Pie
                      data={pieData}
                      dataKey="count"
                      nameKey="priority"
                      cx="50%"
                      cy="50%"
                      outerRadius={80}
                      innerRadius={40}
                    >
                      {pieData.map((entry) => (
                        <Cell key={entry.priority} fill={PRIORITY_COLORS[entry.priority] || '#9ca3af'} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value: number, name: string) => [`${value} 个`, PRIORITY_LABELS[name] || name]}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="flex-1 space-y-2">
                  {pieData.map((p) => (
                    <div key={p.priority} className="flex items-center gap-2 text-sm">
                      <div
                        className="w-3 h-3 rounded-full"
                        style={{ backgroundColor: PRIORITY_COLORS[p.priority] || '#9ca3af' }}
                      />
                      <span className="text-gray-600">{PRIORITY_LABELS[p.priority] || p.priority}</span>
                      <span className="text-gray-400 ml-auto">{p.count}</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="h-[220px] flex items-center justify-center text-gray-400 text-sm">暂无数据</div>
            )}
          </motion.div>
        </div>
      </div>
    </div>
  );
}
