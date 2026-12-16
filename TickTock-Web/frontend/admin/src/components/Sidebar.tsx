import SourceLink from '../../../SourceLink';
import { NavLink } from 'react-router';
import { LayoutDashboard, Users, CheckSquare, List, Bell, FileText, Settings, LogOut } from 'lucide-react';
import { useAuthStore } from '../store/authStore';

export function Sidebar() {
  const admin = useAuthStore((state) => state.admin);

  const navItems = [
    { to: '/dashboard', icon: LayoutDashboard, label: '仪表盘' },
    { type: 'divider' },
    { to: '/users', icon: Users, label: '用户管理' },
    { to: '/tasks', icon: CheckSquare, label: '任务数据' },
    { to: '/groups', icon: List, label: '清单管理' },
    { type: 'divider' },
    { to: '/announcements', icon: Bell, label: '系统公告' },
    { to: '/logs', icon: FileText, label: '操作日志' },
  ];

  if (admin?.role === 'SUPER') {
    navItems.push({ type: 'divider' });
    navItems.push({ to: '/settings', icon: Settings, label: '系统配置' });
  }

  return (
    <div className="w-[220px] bg-white border-r border-gray-200 h-full flex flex-col shrink-0">
      <div className="p-6">
        <span className="font-bold text-lg tracking-tight">TickTock Admin</span>
      </div>

      <nav className="flex-1 px-4 space-y-1 overflow-y-auto">
        {navItems.map((item, index) => {
          if (item.type === 'divider') {
            return <div key={`div-${index}`} className="h-px bg-gray-100 my-4 mx-2" />;
          }

          const Icon = item.icon!;
          return (
            <NavLink
              key={item.to}
              to={item.to!}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  isActive ? 'bg-primary/10 text-primary' : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
                }`
              }
            >
              <Icon className="w-5 h-5" />
              {item.label}
            </NavLink>
          );
        })}
      </nav>
      <SourceLink />
    </div>
  );
}
