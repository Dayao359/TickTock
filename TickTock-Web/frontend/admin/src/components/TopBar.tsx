import { LogOut } from 'lucide-react';
import { useAuthStore } from '../store/authStore';
import { useNavigate } from 'react-router';
import { logout as apiLogout } from '../api/auth';
import { useQueryClient } from '@tanstack/react-query';

export function TopBar() {
  const { admin, logout } = useAuthStore();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const handleLogout = async () => {
    try {
      await apiLogout();
    } catch {
      // 即使服务端 logout 失败也继续本地清理
    }
    queryClient.clear();
    logout();
    navigate('/login');
  };

  return (
    <header className="h-16 bg-white border-b border-gray-200 flex items-center justify-between px-6 shrink-0">
      <div className="flex items-center gap-4"></div>

      <div className="flex items-center gap-4">
        <div className="flex items-center gap-3">
          <div className="text-sm text-right">
            <div className="font-medium text-gray-900">{admin?.name}</div>
            <div className="text-xs text-gray-500">{admin?.role === 'SUPER' ? '超级管理员' : '普通管理员'}</div>
          </div>
          <div className="w-9 h-9 rounded-full bg-primary/10 text-primary flex items-center justify-center font-semibold">
            {admin?.name.charAt(0).toUpperCase()}
          </div>
        </div>

        <button
          onClick={handleLogout}
          className="p-2 rounded-full hover:bg-red-50 text-gray-400 hover:text-red-500 transition-colors ml-2"
          title="退出登录"
        >
          <LogOut className="w-5 h-5" />
        </button>
      </div>
    </header>
  );
}
