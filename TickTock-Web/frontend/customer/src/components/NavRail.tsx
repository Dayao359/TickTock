import { useWorkspaceRefresh } from '../realtime/workspace';
import { useState, useRef, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useToast } from '../contexts/ToastContext';
import { useAuth } from '../store/AuthStore';
import { useTaskStore } from '../store/TaskStore';
import { useTheme } from '../hooks/useTheme';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../api/client';
import { useWorkspace } from '../mobile/workspace';
import {
  CheckSquare,
  Calendar,
  Timer,
  Grid,
  Hourglass,
  Search,
  Bell,
  Power,
  PanelLeftClose,
  PanelLeftOpen,
  X,
  Moon,
  Sun,
  BarChart3,
  Settings,
} from 'lucide-react';

interface NavRailProps {
  isExpanded: boolean;
  setIsExpanded: (val: boolean) => void;
  activeModule: string;
  setActiveModule: (val: string) => void;
  onNavigateToTask: (taskId: string) => void;
}

export default function NavRail({
  isExpanded,
  setIsExpanded,
  activeModule,
  setActiveModule,
  onNavigateToTask,
}: NavRailProps) {
  const { showToast } = useToast();
  const { user, logout } = useAuth();
  const { profileId } = useWorkspace();
  const { searchTasks, notifications, markNotificationRead, clearNotifications } = useTaskStore();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();

  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [apiResults, setApiResults] = useState<any[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchVersion = useRef(0);
  const debounceRef = useRef<ReturnType<typeof setTimeout>>();

  // 客户端即时搜索
  const localResults = searchQuery.trim() ? searchTasks(searchQuery) : [];

  // 合并本地 + API 结果，去重
  const searchResults = (() => {
    if (!searchQuery.trim()) return [];
    const localIds = new Set(localResults.map((t: any) => t.id));
    const remoteOnly = apiResults.filter((t) => !localIds.has(t.id));
    return [...localResults, ...remoteOnly];
  })();

  // 防抖调用后端搜索 API
  const searchFromApi = useCallback((keyword: string) => {
    const version = ++searchVersion.current;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (profileId || !keyword.trim()) {
      setApiResults([]);
      setIsSearching(false);
      return;
    }
    setIsSearching(true);
    debounceRef.current = setTimeout(async () => {
      try {
        const res: any = await apiClient.get('/tasks/search', {
          params: { keyword, pageSize: 50 }, silent: true, workspaceId: user?.id,
        });
        if (res.success && searchVersion.current === version) {
          const normalized = (res.data?.data || []).map((t: any) => ({
            ...t,
            tags: typeof t.tags === 'string' ? JSON.parse(t.tags || '[]') : t.tags || [],
            subtasks: typeof t.subtasks === 'string' ? JSON.parse(t.subtasks || '[]') : t.subtasks || [],
          }));
          setApiResults(normalized);
        }
      } catch {
        // 后端搜索失败时静默降级到本地搜索
      } finally {
        if (searchVersion.current === version) setIsSearching(false);
      }
    }, 300);
  }, [profileId, user?.id]);
  useWorkspaceRefresh(['tasks', 'groups'], () => {
    setApiResults([]);
    searchFromApi(searchQuery);
  }, showSearch && !!searchQuery.trim());

  const handleSearchChange = (e: { target: { value: string } }) => {
    const value = e.target.value;
    setSearchQuery(value);
    searchFromApi(value);
  };

  const unreadCount = notifications.filter((n) => !n.read).length;

  useEffect(() => {
    if (showSearch) searchInputRef.current?.focus();
    if (!showSearch) {
      setSearchQuery('');
      setApiResults([]);
    }
    return () => {
      searchVersion.current++;
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [showSearch]);

  const navItems = [
    { id: 'taskhub', icon: CheckSquare, label: '任务中心' },
    { id: 'timeline', icon: Calendar, label: '时光日历' },
    { id: 'focuslab', icon: Timer, label: '专注工坊' },
    { id: 'prioritygrid', icon: Grid, label: '优先矩阵' },
    { id: 'countdown', icon: Hourglass, label: '倒数沙漏' },
    ...(profileId ? [{ id: 'habits', icon: CheckSquare, label: '习惯打卡' }] : []),
    { id: 'statistics', icon: BarChart3, label: '数据统计' },
    { id: 'settings', icon: Settings, label: '个人设置' },
  ];

  const handleLogout = async () => {
    if (profileId) { navigate('/local-users'); return; }
    await logout();
    showToast('已退出登录', 'info');
    navigate('/login');
  };

  /** 点击搜索结果：跳转到任务 */
  const handleSearchResultClick = (taskId: string, taskTitle: string) => {
    setShowSearch(false);
    setSearchQuery('');
    onNavigateToTask(taskId);
    showToast(`已定位到「${taskTitle}」`, 'info');
  };

  return (
    <>
      <motion.div
        initial={false}
        animate={{ width: isExpanded ? 200 : 64 }}
        transition={{ duration: 0.2, ease: 'easeOut' }}
        className="h-full bg-surface border-r border-gray-200 flex flex-col justify-between py-4 flex-shrink-0 relative overflow-hidden"
      >
        <div className="flex flex-col gap-2 px-2">
          <div className="flex items-center justify-center h-12 mb-4">
            <div className="bg-primary/10 p-2 rounded-xl flex-shrink-0">
              <Timer className="w-6 h-6 text-primary" />
            </div>
            {isExpanded && (
              <motion.span
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="ml-3 font-bold text-lg text-gray-900 whitespace-nowrap"
              >
                TickTock
              </motion.span>
            )}
          </div>

          {navItems.map((item) => (
            <button
              key={item.id}
              onClick={() => setActiveModule(item.id)}
              className={`flex items-center h-12 rounded-xl px-3 transition-colors hover:bg-gray-100 group relative active:scale-95 ${
                activeModule === item.id ? 'bg-primary/10 text-primary' : 'text-gray-600'
              }`}
              title={!isExpanded ? item.label : undefined}
            >
              <item.icon
                className={`w-5 h-5 flex-shrink-0 ${activeModule === item.id ? 'text-primary' : 'text-gray-500'}`}
              />
              {isExpanded && <span className="ml-3 font-medium whitespace-nowrap">{item.label}</span>}
              {!isExpanded && (
                <div className="absolute left-full ml-2 px-2 py-1 bg-gray-800 text-white text-xs rounded opacity-0 group-hover:opacity-100 pointer-events-none whitespace-nowrap z-50">
                  {item.label}
                </div>
              )}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-2 px-2">
          {/* 搜索 */}
          <button
            onClick={() => {
              setShowSearch(true);
              setShowNotifications(false);
            }}
            className="flex items-center h-12 rounded-xl px-3 transition-colors hover:bg-gray-100 text-gray-600 group relative active:scale-95"
            title={!isExpanded ? '智能搜索' : undefined}
          >
            <Search className="w-5 h-5 flex-shrink-0 text-gray-500" />
            {isExpanded && <span className="ml-3 font-medium whitespace-nowrap">智能搜索</span>}
            {!isExpanded && (
              <div className="absolute left-full ml-2 px-2 py-1 bg-gray-800 text-white text-xs rounded opacity-0 group-hover:opacity-100 pointer-events-none whitespace-nowrap z-50">
                智能搜索
              </div>
            )}
          </button>

          {/* 通知 */}
          <button
            onClick={() => {
              setShowNotifications(!showNotifications);
              setShowSearch(false);
            }}
            className="flex items-center h-12 rounded-xl px-3 transition-colors hover:bg-gray-100 text-gray-600 group relative active:scale-95"
            title={!isExpanded ? '通知中心' : undefined}
          >
            <div className="relative">
              <Bell className="w-5 h-5 flex-shrink-0 text-gray-500" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 w-2 h-2 bg-accent rounded-full border-2 border-surface"></span>
              )}
            </div>
            {isExpanded && <span className="ml-3 font-medium whitespace-nowrap">通知中心</span>}
            {!isExpanded && (
              <div className="absolute left-full ml-2 px-2 py-1 bg-gray-800 text-white text-xs rounded opacity-0 group-hover:opacity-100 pointer-events-none whitespace-nowrap z-50">
                通知中心
              </div>
            )}
          </button>

          {/* 暗黑模式切换 */}
          <button
            onClick={toggleTheme}
            className="flex items-center h-12 rounded-xl px-3 transition-colors hover:bg-gray-100 text-gray-600 group relative active:scale-95"
            title={!isExpanded ? (theme === 'dark' ? '切换到浅色' : '切换到深色') : undefined}
          >
            {theme === 'dark' ? (
              <Sun className="w-5 h-5 flex-shrink-0 text-gray-500" />
            ) : (
              <Moon className="w-5 h-5 flex-shrink-0 text-gray-500" />
            )}
            {isExpanded && (
              <span className="ml-3 font-medium whitespace-nowrap">{theme === 'dark' ? '浅色模式' : '深色模式'}</span>
            )}
            {!isExpanded && (
              <div className="absolute left-full ml-2 px-2 py-1 bg-gray-800 text-white text-xs rounded opacity-0 group-hover:opacity-100 pointer-events-none whitespace-nowrap z-50">
                {theme === 'dark' ? '切换到浅色' : '切换到深色'}
              </div>
            )}
          </button>

          {/* 登出 */}
          <button
            onClick={handleLogout}
            className="flex items-center h-12 rounded-xl px-3 transition-colors hover:bg-red-50 text-gray-600 hover:text-red-500 group relative active:scale-95"
            title={profileId ? '切换本地档案' : '退出登录'}
          >
            <Power className="w-5 h-5 flex-shrink-0" />
            {isExpanded && (
              <span className="ml-3 font-medium whitespace-nowrap text-sm">{profileId ? '切换本地档案' : user?.name || '退出登录'}</span>
            )}
            {!isExpanded && (
              <div className="absolute left-full ml-2 px-2 py-1 bg-gray-800 text-white text-xs rounded opacity-0 group-hover:opacity-100 pointer-events-none whitespace-nowrap z-50">
                {profileId ? '切换本地档案' : '退出登录'}
              </div>
            )}
          </button>

          <button
            onClick={() => setIsExpanded(!isExpanded)}
            className="flex items-center h-12 rounded-xl px-3 transition-colors hover:bg-gray-100 text-gray-400 mt-2 active:scale-95"
          >
            {isExpanded ? <PanelLeftClose className="w-5 h-5" /> : <PanelLeftOpen className="w-5 h-5" />}
            {isExpanded && <span className="ml-3 text-sm">收起侧栏</span>}
          </button>
        </div>
      </motion.div>

      {/* ─── 搜索弹窗 ─── */}
      <AnimatePresence>
        {showSearch && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/30 z-50 flex items-start justify-center pt-[15vh]"
            onClick={() => setShowSearch(false)}
          >
            <motion.div
              initial={{ opacity: 0, y: -20, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -20, scale: 0.95 }}
              className="bg-surface rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-3 px-5 py-4 border-b border-gray-100">
                <Search className="w-5 h-5 text-gray-400" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={handleSearchChange}
                  placeholder="搜索任务标题、内容或标签..."
                  className="flex-1 text-base outline-none bg-transparent placeholder-gray-400"
                />
                <button onClick={() => setShowSearch(false)} className="p-1 text-gray-400 hover:text-gray-600">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="max-h-[50vh] overflow-y-auto">
                {searchQuery.trim() === '' ? (
                  <div className="py-8 text-center text-sm text-gray-400">输入关键词开始搜索</div>
                ) : isSearching && searchResults.length === 0 ? (
                  <div className="py-8 text-center text-sm text-gray-400">搜索中...</div>
                ) : searchResults.length === 0 ? (
                  <div className="py-8 text-center text-sm text-gray-400">未找到匹配的任务</div>
                ) : (
                  <>
                    <div className="px-5 py-2 text-xs text-gray-400 border-b border-gray-50">
                      找到 {searchResults.length} 个结果{isSearching ? '，搜索中...' : ''}
                    </div>
                    {searchResults.map((task) => (
                      <button
                        key={task.id}
                        onClick={() => handleSearchResultClick(task.id, task.title)}
                        className="w-full flex items-start gap-3 px-5 py-3 hover:bg-gray-50 transition-colors text-left border-b border-gray-50"
                      >
                        <CheckSquare
                          className={`w-4 h-4 mt-0.5 flex-shrink-0 ${task.completed ? 'text-success' : 'text-gray-400'}`}
                        />
                        <div className="flex-1 min-w-0">
                          <p
                            className={`text-sm font-medium truncate ${task.completed ? 'text-gray-400 line-through' : 'text-gray-800'}`}
                          >
                            {task.title}
                          </p>
                          {task.content && <p className="text-xs text-gray-400 truncate mt-0.5">{task.content}</p>}
                          {task.tags.length > 0 && (
                            <div className="flex gap-1 mt-1">
                              {task.tags.map((t) => (
                                <span key={t} className="text-xs bg-primary/10 text-primary px-1.5 py-0.5 rounded">
                                  {t}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </button>
                    ))}
                  </>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ─── 通知面板 ─── */}
      <AnimatePresence>
        {showNotifications && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50"
            onClick={() => setShowNotifications(false)}
          >
            <motion.div
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className="absolute left-16 bottom-20 w-80 bg-surface rounded-xl shadow-2xl border border-gray-100 overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
                <span className="font-semibold text-gray-700 text-sm">通知中心</span>
                {notifications.length > 0 && (
                  <button onClick={clearNotifications} className="text-xs text-gray-400 hover:text-gray-600">
                    清空
                  </button>
                )}
              </div>
              <div className="max-h-[300px] overflow-y-auto">
                {notifications.length === 0 ? (
                  <div className="py-8 text-center text-sm text-gray-400">暂无通知</div>
                ) : (
                  notifications.slice(0, 20).map((n) => (
                    <div
                      key={n.id}
                      onClick={() => markNotificationRead(n.id)}
                      className={`px-4 py-3 border-b border-gray-50 cursor-pointer hover:bg-gray-50 transition-colors ${!n.read ? 'bg-primary/5' : ''}`}
                    >
                      <p className="text-sm text-gray-700">{n.message}</p>
                      <p className="text-xs text-gray-400 mt-1">
                        {new Date(n.time).toLocaleString('zh-CN', { hour: '2-digit', minute: '2-digit' })}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
