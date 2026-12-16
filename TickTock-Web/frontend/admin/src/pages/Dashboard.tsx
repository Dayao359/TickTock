import { adminSession } from '../../../userSession';
import { useQuery } from '@tanstack/react-query';
import { usePageTitle } from '../hooks/usePageTitle';
import { StatCard } from '../components/StatCard';
import { Users, CheckSquare, Activity, CheckCircle2, Radio } from 'lucide-react';
import { getDashboardStats, getUserTrend, getTaskTrend, getTopUsers } from '../api/stats';
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { connectAdminSocket } from '../realtime/socket';

const COLORS = ['#5B5FEF', '#FF6B6B', '#10B981', '#F59E0B', '#8B5CF6', '#64748B'];

export default function Dashboard() {
  usePageTitle('数据总览');
  const [trendDays, setTrendDays] = useState(30);
  const [onlineUsers, setOnlineUsers] = useState<number>(0);

  useEffect(() => {
    const token = adminSession.current()?.token;
    const socket = connectAdminSocket(token);
    if (!socket) return;

    const handleOnlineUsers = (payload: { count?: number }) => {
      setOnlineUsers(payload?.count ?? 0);
    };

    socket.on('presence:online-users', handleOnlineUsers);

    return () => {
      socket.off('presence:online-users', handleOnlineUsers);
    };
  }, []);

  const { data: stats, isLoading: statsLoading } = useQuery({
    queryKey: ['dashboardStats'],
    queryFn: getDashboardStats,
  });

  const { data: userTrend } = useQuery({
    queryKey: ['userTrend', trendDays],
    queryFn: () => getUserTrend(trendDays),
  });

  const { data: taskTrend } = useQuery({
    queryKey: ['taskTrend', trendDays],
    queryFn: () => getTaskTrend(trendDays),
  });

  const { data: topUsers } = useQuery({
    queryKey: ['topUsers'],
    queryFn: getTopUsers,
  });

  const priorityData = stats
    ? Object.entries(stats.priorityDistribution).map(([name, value]) => ({ name, value }))
    : [];
  const repeatData = stats ? Object.entries(stats.repeatDistribution).map(([name, value]) => ({ name, value })) : [];

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-6">
        <StatCard
          title="注册用户总数"
          value={stats?.totalUsers ?? '-'}
          icon={<Users className="w-5 h-5" />}
          trend={{ value: stats?.newUsersToday ?? 0, isPositive: (stats?.newUsersToday ?? 0) > 0 }}
        />
        <StatCard title="活跃用户 (7日)" value={stats?.activeUsers7d ?? '-'} icon={<Activity className="w-5 h-5" />} />
        <StatCard title="任务总数" value={stats?.totalTasks ?? '-'} icon={<CheckSquare className="w-5 h-5" />} />
        <StatCard
          title="今日完成任务数"
          value={stats?.completedTasksToday ?? '-'}
          icon={<CheckCircle2 className="w-5 h-5" />}
        />
        <StatCard title="实时在线用户" value={onlineUsers} icon={<Radio className="w-5 h-5" />} />
      </div>

      <div className="flex justify-end">
        <select
          value={trendDays}
          onChange={(e) => setTrendDays(Number(e.target.value))}
          className="bg-white border border-gray-200 rounded-lg px-3 py-1.5 text-sm"
        >
          <option value={7}>近 7 天</option>
          <option value={30}>近 30 天</option>
          <option value={90}>近 90 天</option>
        </select>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white p-6 rounded-2xl border border-gray-100">
          <h3 className="text-lg font-semibold mb-6">新增用户趋势</h3>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={userTrend}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" />
                <XAxis dataKey="date" tick={{ fontSize: 12 }} tickMargin={10} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip
                  contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}
                />
                <Line type="monotone" dataKey="value" stroke="#5B5FEF" strokeWidth={3} dot={false} name="新增用户" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-gray-100">
          <h3 className="text-lg font-semibold mb-6">任务活跃度趋势</h3>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={taskTrend}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" />
                <XAxis dataKey="date" tick={{ fontSize: 12 }} tickMargin={10} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip
                  contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}
                />
                <Legend />
                <Bar dataKey="value" fill="#5B5FEF" name="新增任务" radius={[4, 4, 0, 0]} />
                <Bar dataKey="value2" fill="#10B981" name="完成任务" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white p-6 rounded-2xl border border-gray-100">
          <h3 className="text-lg font-semibold mb-6">任务优先级分布</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={priorityData}
                  cx="50%"
                  cy="50%"
                  innerRadius={60}
                  outerRadius={80}
                  paddingAngle={5}
                  dataKey="value"
                >
                  {priorityData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-gray-100">
          <h3 className="text-lg font-semibold mb-6">重复规则分布</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={repeatData}
                  cx="50%"
                  cy="50%"
                  innerRadius={60}
                  outerRadius={80}
                  paddingAngle={5}
                  dataKey="value"
                >
                  {repeatData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white p-6 rounded-2xl border border-gray-100 overflow-hidden flex flex-col">
          <h3 className="text-lg font-semibold mb-4 shrink-0">Top 10 活跃用户</h3>
          <div className="flex-1 overflow-y-auto pr-2">
            <div className="space-y-4">
              {topUsers?.map((user, i) => (
                <div key={user.id} className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold text-xs">
                      {i + 1}
                    </div>
                    <div>
                      <div className="text-sm font-medium">{user.name}</div>
                      <div className="text-xs text-gray-500">{user.email}</div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-medium text-gray-900">{user.taskCount} 任务</div>
                    <div className="text-xs text-success">{user.completedCount} 完成</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </motion.div>
  );
}
