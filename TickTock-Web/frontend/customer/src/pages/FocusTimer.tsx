import { accountKey } from '../../../endpoints';
import { useAuth } from '../store/AuthStore';
import { useState, useEffect, useRef, useCallback } from 'react';
import {
  Play,
  Pause,
  SkipForward,
  Settings,
  Trash2,
  Clock,
  Coffee,
  RotateCcw,
  Search,
  CheckSquare,
  X,
} from 'lucide-react';
import { useTaskStore } from '../store/TaskStore';
import { useWorkspaceRefresh } from '../realtime/workspace';
import { useWorkspace } from '../mobile/workspace';

interface FocusSession {
  id: string;
  type: 'focus' | 'break';
  duration: number; // 秒
  startTime: string;
  endTime: string;
  taskId: string | null;
}

interface FocusSettings {
  focusMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  sessionsBeforeLongBreak: number;
}

interface FocusTimerProps {
  onNavigateToTask: (taskId: string) => void;
}

const DEFAULT_SETTINGS: FocusSettings = {
  focusMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  sessionsBeforeLongBreak: 4,
};

const uid = () => Math.random().toString(36).substring(2, 10) + Date.now().toString(36);

function loadJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export default function FocusTimer({ onNavigateToTask }: FocusTimerProps) {
  const { tasks, groups } = useTaskStore();
  const { client: apiClient, profileId } = useWorkspace();
  const { user } = useAuth();
  const suffix = '/' + (profileId || accountKey(user.id));

  // ── Task selector ──
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [taskSearch, setTaskSearch] = useState('');
  const [showTaskPicker, setShowTaskPicker] = useState(false);

  const activeTasks = tasks.filter((t) => !t.deleted && !t.completed);
  const filteredTasks = taskSearch.trim()
    ? activeTasks.filter((t) => t.title.toLowerCase().includes(taskSearch.toLowerCase()))
    : activeTasks;
  const selectedTask = activeTasks.find((t) => t.id === selectedTaskId) ?? null;
  const getGroupLabel = (gId: string) => groups.find((g) => g.id === gId)?.label ?? '';

  // ── Timer state ──
  const [settings, setSettings] = useState<FocusSettings>(() => loadJSON('ticktock_focus_settings' + suffix, DEFAULT_SETTINGS));
  const [sessions, setSessions] = useState<FocusSession[]>(() => loadJSON('ticktock_focus_sessions' + suffix, []));
  const [showSettings, setShowSettings] = useState(false);
  const [tempSettings, setTempSettings] = useState<FocusSettings>(settings);

  const savedTimerState = loadJSON<{
    mode: string;
    timeLeft: number;
    completed: number;
    startTime: string;
    running: boolean;
  }>('ticktock_timer_state' + suffix, {
    mode: 'focus',
    timeLeft: settings.focusMinutes * 60,
    completed: 0,
    startTime: '',
    running: false,
  });

  const [mode, setMode] = useState<'focus' | 'shortBreak' | 'longBreak'>(
    () => (savedTimerState.mode as 'focus' | 'shortBreak' | 'longBreak') || 'focus',
  );
  const [isRunning, setIsRunning] = useState(false);
  const [timeLeft, setTimeLeft] = useState(() => {
    if (savedTimerState.running && savedTimerState.startTime) {
      const elapsed = Math.floor((Date.now() - new Date(savedTimerState.startTime).getTime()) / 1000);
      return Math.max(0, savedTimerState.timeLeft - elapsed);
    }
    return savedTimerState.timeLeft;
  });
  const [completedSessions, setCompletedSessions] = useState(savedTimerState.completed);

  // 专注统计数据（从后端获取）
  const [focusStats, setFocusStats] = useState<{
    weekMinutes: number;
    weekSessions: number;
    totalMinutes: number;
    dailyFocus: { date: string; minutes: number }[];
  } | null>(null);

  const intervalRef = useRef<number | null>(null);
  const startTimeRef = useRef<string>(savedTimerState.running ? savedTimerState.startTime : '');

  // Persist
  useEffect(() => {
    localStorage.setItem('ticktock_focus_settings' + suffix, JSON.stringify(settings));
  }, [settings, suffix]);
  useEffect(() => {
    localStorage.setItem('ticktock_focus_sessions' + suffix, JSON.stringify(sessions));
  }, [sessions, suffix]);
  useEffect(() => {
    localStorage.setItem(
      'ticktock_timer_state' + suffix,
      JSON.stringify({
        mode,
        timeLeft,
        completed: completedSessions,
        startTime: startTimeRef.current,
        running: isRunning,
      }),
    );
  }, [mode, timeLeft, completedSessions, isRunning, suffix]);

  const [statsRevision, setStatsRevision] = useState(0);
  const localCount = profileId ? sessions.length : 0;
  useWorkspaceRefresh(['focus-sessions'], () => setStatsRevision(n => n + 1));
  useEffect(() => {
    let active = true;
    apiClient.get('/stats', { silent: statsRevision > 0 })
      .then(({ success, data }) => {
        if (active && success) {
          setFocusStats({
            weekMinutes: data.focus.weekMinutes,
            weekSessions: data.focus.weekSessions,
            totalMinutes: data.focus.totalMinutes,
            dailyFocus: data.charts.dailyFocus,
          });
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, [apiClient, localCount, statsRevision]);

  // Keep the running timer independent of server history. The API only stores
  // startedAt + duration, so retain break labels for legacy sessions recorded here.
  const historyVersion = useRef(0);
  useEffect(() => {
    if (profileId) return;
    let active = true;
    const revision = ++historyVersion.current;
    apiClient.get('/focus-sessions', { silent: true }).then(({ data }) => {
      if (!active || revision !== historyVersion.current || !Array.isArray(data)) return;
      setSessions(previous => {
        const known = new Map(previous.map(item => [item.startTime, item.type]));
        return data.map(item => ({
          id: item.id, taskId: item.taskId, type: known.get(item.startedAt) ?? 'focus',
          duration: item.duration, startTime: item.startedAt,
          endTime: new Date(Date.parse(item.startedAt) + item.duration * 1000).toISOString(),
        }));
      });
    }).catch(() => { /* Leave the last successful account cache intact. */ });
    return () => { active = false; };
  }, [apiClient, profileId, statsRevision]);

  const totalSeconds =
    mode === 'focus'
      ? settings.focusMinutes * 60
      : mode === 'shortBreak'
        ? settings.shortBreakMinutes * 60
        : settings.longBreakMinutes * 60;

  const progress = 1 - timeLeft / totalSeconds;
  const minutes = Math.floor(timeLeft / 60);
  const seconds = timeLeft % 60;

  const modeLabel = mode === 'focus' ? '专注时间' : mode === 'shortBreak' ? '短休息' : '长休息';
  const modeColor = mode === 'focus' ? '#5B5FEF' : mode === 'shortBreak' ? '#10B981' : '#F59E0B';

  const recordSession = useCallback((completed: boolean) => {
    const duration = completed ? totalSeconds : totalSeconds - timeLeft;
    if (mode !== 'focus' || !startTimeRef.current || duration <= 0 || (!completed && duration < 60)) return;
    const session: FocusSession = {
      id: uid(),
      type: 'focus',
      duration,
      startTime: startTimeRef.current,
      endTime: new Date().toISOString(),
      taskId: selectedTaskId,
    };
    historyVersion.current++;
    setSessions((prev) => [session, ...prev].slice(0, 100));
    // 同步到 API
    apiClient
      .post('/focus-sessions', {
        taskId: session.taskId,
        duration: session.duration,
        startedAt: session.startTime,
        completed,
      })
      .catch(() => {
        /* 静默处理 */
      });
  }, [apiClient, mode, totalSeconds, timeLeft, selectedTaskId]);

  useEffect(() => {
    if (isRunning) {
      if (!startTimeRef.current) startTimeRef.current = new Date().toISOString();
      intervalRef.current = window.setInterval(() => {
        setTimeLeft((prev) => {
          if (prev <= 1) {
            setIsRunning(false);
            clearInterval(intervalRef.current!);
            recordSession(true);
            startTimeRef.current = '';
            if (mode === 'focus') {
              const newCompleted = completedSessions + 1;
              setCompletedSessions(newCompleted);
              if (newCompleted % settings.sessionsBeforeLongBreak === 0) {
                setMode('longBreak');
                return settings.longBreakMinutes * 60;
              } else {
                setMode('shortBreak');
                return settings.shortBreakMinutes * 60;
              }
            } else {
              setMode('focus');
              return settings.focusMinutes * 60;
            }
          }
          return prev - 1;
        });
      }, 1000);
    }
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [isRunning, mode, completedSessions, settings, recordSession]);

  const toggleTimer = () => {
    setIsRunning(!isRunning);
  };

  const skipPhase = () => {
    setIsRunning(false);
    if (intervalRef.current) clearInterval(intervalRef.current);
    if (isRunning) recordSession(false);
    startTimeRef.current = '';
    if (mode === 'focus') {
      const newCompleted = completedSessions + 1;
      setCompletedSessions(newCompleted);
      if (newCompleted % settings.sessionsBeforeLongBreak === 0) {
        setMode('longBreak');
        setTimeLeft(settings.longBreakMinutes * 60);
      } else {
        setMode('shortBreak');
        setTimeLeft(settings.shortBreakMinutes * 60);
      }
    } else {
      setMode('focus');
      setTimeLeft(settings.focusMinutes * 60);
    }
  };

  const resetTimer = () => {
    setIsRunning(false);
    if (intervalRef.current) clearInterval(intervalRef.current);
    startTimeRef.current = '';
    setTimeLeft(totalSeconds);
  };

  const saveSettings = () => {
    setSettings(tempSettings);
    setShowSettings(false);
    if (!isRunning) {
      if (mode === 'focus') setTimeLeft(tempSettings.focusMinutes * 60);
      else if (mode === 'shortBreak') setTimeLeft(tempSettings.shortBreakMinutes * 60);
      else setTimeLeft(tempSettings.longBreakMinutes * 60);
    }
  };

  const clearHistory = () => {
    historyVersion.current++;
    setSessions([]);
  };

  const formatDuration = (s: number) => {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return m > 0 ? `${m}分${sec > 0 ? sec + '秒' : ''}` : `${sec}秒`;
  };

  const todaySessions = sessions.filter(
    (s) => s.type === 'focus' && s.startTime.slice(0, 10) === new Date().toISOString().slice(0, 10),
  );
  const todayFocusMinutes = Math.floor(todaySessions.reduce((sum, s) => sum + s.duration, 0) / 60);

  // 圆环 SVG
  const radius = 120;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - progress);

  return (
    <div className="h-full bg-surface flex overflow-hidden" onClick={() => setShowTaskPicker(false)}>
      {/* 主区域 */}
      <div className="flex-1 flex flex-col items-center justify-center relative">
        {/* 设置按钮 */}
        <button
          onClick={(e) => {
            e.stopPropagation();
            setTempSettings(settings);
            setShowSettings(!showSettings);
          }}
          className="absolute top-5 right-5 p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
        >
          <Settings className="w-5 h-5" />
        </button>

        {/* ── 关联任务选择器 ── */}
        <div className="relative mb-6" onClick={(e) => e.stopPropagation()}>
          <button
            onClick={() => setShowTaskPicker((p) => !p)}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm transition-colors max-w-xs ${selectedTask ? 'bg-primary/10 text-primary' : 'bg-gray-100 hover:bg-gray-200 text-gray-600'}`}
          >
            <CheckSquare className="w-4 h-4 flex-shrink-0" />
            <span className="truncate max-w-[180px]">{selectedTask ? selectedTask.title : '选择关联任务（可选）'}</span>
            {selectedTask && (
              <span
                role="button"
                tabIndex={0}
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedTaskId(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.stopPropagation();
                    setSelectedTaskId(null);
                  }
                }}
                className="ml-1 text-primary/60 hover:text-primary"
              >
                <X className="w-3 h-3" />
              </span>
            )}
          </button>

          {showTaskPicker && (
            <div className="absolute top-full left-1/2 -translate-x-1/2 mt-1 bg-surface rounded-xl shadow-2xl border border-gray-100 z-30 w-72">
              <div className="flex items-center gap-2 px-3 py-2 border-b border-gray-100">
                <Search className="w-4 h-4 text-gray-400 flex-shrink-0" />
                <input
                  type="text"
                  value={taskSearch}
                  onChange={(e) => setTaskSearch(e.target.value)}
                  placeholder="搜索任务..."
                  autoFocus
                  className="flex-1 text-sm outline-none bg-transparent"
                  onClick={(e) => e.stopPropagation()}
                />
              </div>
              <div className="max-h-52 overflow-y-auto py-1">
                <button
                  onClick={() => {
                    setSelectedTaskId(null);
                    setShowTaskPicker(false);
                    setTaskSearch('');
                  }}
                  className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-50 ${!selectedTaskId ? 'text-primary' : 'text-gray-500'}`}
                >
                  不关联任务
                </button>
                {filteredTasks.length === 0 && (
                  <div className="py-4 text-center text-xs text-gray-400">没有匹配的任务</div>
                )}
                {filteredTasks.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => {
                      setSelectedTaskId(t.id);
                      setShowTaskPicker(false);
                      setTaskSearch('');
                    }}
                    className={`w-full text-left px-4 py-2 hover:bg-gray-50 ${selectedTaskId === t.id ? 'bg-primary/5' : ''}`}
                  >
                    <div
                      className={`text-sm font-medium truncate ${selectedTaskId === t.id ? 'text-primary' : 'text-gray-800'}`}
                    >
                      {t.title}
                    </div>
                    {t.group && <div className="text-xs text-gray-400 mt-0.5">{getGroupLabel(t.group)}</div>}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* 模式切换 */}
        <div className="flex gap-2 mb-8">
          {[
            { key: 'focus', label: '专注', icon: Clock },
            { key: 'shortBreak', label: '短休', icon: Coffee },
            { key: 'longBreak', label: '长休', icon: Coffee },
          ].map((m) => (
            <button
              key={m.key}
              onClick={() => {
                if (!isRunning) {
                  setMode(m.key as 'focus' | 'shortBreak' | 'longBreak');
                  setTimeLeft(
                    m.key === 'focus'
                      ? settings.focusMinutes * 60
                      : m.key === 'shortBreak'
                        ? settings.shortBreakMinutes * 60
                        : settings.longBreakMinutes * 60,
                  );
                }
              }}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${mode === m.key ? 'bg-primary/10 text-primary' : 'text-gray-500 hover:bg-gray-100'}`}
            >
              <m.icon className="w-4 h-4" /> {m.label}
            </button>
          ))}
        </div>

        {/* 圆环计时器 */}
        <div className="relative w-72 h-72 mb-8">
          <svg className="w-full h-full -rotate-90" viewBox="0 0 280 280">
            <circle cx="140" cy="140" r={radius} fill="none" stroke="#E5E7EB" strokeWidth="8" />
            <circle
              cx="140"
              cy="140"
              r={radius}
              fill="none"
              stroke={modeColor}
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
              className="transition-all duration-1000 ease-linear"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <div className="text-5xl font-bold text-gray-800 tabular-nums tracking-wider">
              {String(minutes).padStart(2, '0')}:{String(seconds).padStart(2, '0')}
            </div>
            <div className="text-sm text-gray-500 mt-2">{modeLabel}</div>
          </div>
        </div>

        {/* 控制按钮 */}
        <div className="flex items-center gap-4">
          <button
            onClick={resetTimer}
            className="p-3 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-full transition-colors"
            title="重置"
          >
            <RotateCcw className="w-5 h-5" />
          </button>
          <button
            onClick={toggleTimer}
            className="w-16 h-16 rounded-full flex items-center justify-center text-white shadow-lg hover:shadow-xl transition-all active:scale-95"
            style={{ backgroundColor: modeColor }}
          >
            {isRunning ? <Pause className="w-7 h-7" /> : <Play className="w-7 h-7 ml-1" />}
          </button>
          <button
            onClick={skipPhase}
            className="p-3 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-full transition-colors"
            title="跳过"
          >
            <SkipForward className="w-5 h-5" />
          </button>
        </div>

        {/* 今日统计 */}
        <div className="mt-8 flex items-center gap-6 text-sm text-gray-500">
          <div className="text-center">
            <div className="text-2xl font-bold text-gray-800">{completedSessions}</div> 次专注
          </div>
          <div className="w-px h-8 bg-gray-200" />
          <div className="text-center">
            <div className="text-2xl font-bold text-gray-800">{todayFocusMinutes}</div> 分钟
          </div>
        </div>
        <p className="mt-3 text-xs text-gray-400 text-center">计时结束或点击跳过时，超过 30 秒的专注/休息会自动记录</p>

        {/* 设置面板 */}
        {showSettings && (
          <div className="absolute top-14 right-5 bg-surface rounded-xl shadow-2xl border border-gray-100 p-5 w-72 z-20">
            <h3 className="font-semibold text-gray-800 mb-4">自定义设置</h3>
            {[
              { key: 'focusMinutes' as const, label: '专注时长（分钟）' },
              { key: 'shortBreakMinutes' as const, label: '短休时长（分钟）' },
              { key: 'longBreakMinutes' as const, label: '长休时长（分钟）' },
              { key: 'sessionsBeforeLongBreak' as const, label: '长休间隔（次）' },
            ].map((item) => (
              <div key={item.key} className="flex items-center justify-between mb-3">
                <span className="text-sm text-gray-600">{item.label}</span>
                <input
                  type="number"
                  min="1"
                  max="120"
                  value={tempSettings[item.key]}
                  onChange={(e) =>
                    setTempSettings((prev) => ({ ...prev, [item.key]: Math.max(1, Number(e.target.value)) }))
                  }
                  className="w-16 px-2 py-1 text-sm text-center border border-gray-200 rounded-md focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
            ))}
            <div className="flex gap-2 mt-4">
              <button
                onClick={saveSettings}
                className="flex-1 px-3 py-2 text-sm bg-primary text-white rounded-lg hover:bg-primary/90 font-medium"
              >
                保存
              </button>
              <button
                onClick={() => setShowSettings(false)}
                className="px-3 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-lg"
              >
                取消
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 右侧历史记录 */}
      <div className="w-72 border-l border-gray-100 flex flex-col overflow-hidden flex-shrink-0">
        {/* 专注统计面板 */}
        {focusStats && (
          <div className="p-4 border-b border-gray-100 flex-shrink-0">
            <div className="grid grid-cols-2 gap-3 mb-3">
              <div className="bg-primary/5 rounded-xl p-2.5 text-center">
                <div className="text-lg font-bold text-primary">{focusStats.weekMinutes}</div>
                <div className="text-xs text-gray-500">本周(分钟)</div>
              </div>
              <div className="bg-blue-50 rounded-xl p-2.5 text-center">
                <div className="text-lg font-bold text-blue-600">{focusStats.weekSessions}</div>
                <div className="text-xs text-gray-500">本周(次)</div>
              </div>
            </div>
            {/* 7天迷你热力图 */}
            <div className="flex items-end gap-1 h-12">
              {focusStats.dailyFocus.map((d) => {
                const max = Math.max(...focusStats.dailyFocus.map((x) => x.minutes), 1);
                const h = Math.max(4, (d.minutes / max) * 48);
                return (
                  <div key={d.date} className="flex-1 flex flex-col items-center gap-0.5">
                    <div
                      className="w-full rounded-sm transition-all"
                      style={{
                        height: `${h}px`,
                        backgroundColor:
                          d.minutes > 0 ? `rgba(91, 95, 239, ${0.3 + (d.minutes / max) * 0.7})` : '#f3f4f6',
                      }}
                      title={`${d.date}: ${d.minutes}分钟`}
                    />
                    <span className="text-[10px] text-gray-400">{d.date.slice(8)}</span>
                  </div>
                );
              })}
            </div>
            <div className="text-[10px] text-gray-400 text-center mt-1">累计 {focusStats.totalMinutes} 分钟</div>
          </div>
        )}

        <div className="p-4 border-b border-gray-100 flex items-center justify-between flex-shrink-0">
          <span className="font-semibold text-gray-700">专注记录</span>
          {sessions.length > 0 && (
            <button
              onClick={clearHistory}
              className="p-1 text-gray-400 hover:text-error transition-colors"
              title={profileId ? '清空记录' : '仅清空当前显示，重新同步后将显示服务器记录'}
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {sessions.length === 0 ? (
            <div className="text-center text-gray-400 text-sm py-8">暂无记录</div>
          ) : (
            sessions.map((s) => {
              const linkedTask = s.taskId ? tasks.find((t) => t.id === s.taskId) : null;
              return (
                <div
                  key={s.id}
                  className={`p-3 rounded-lg border ${s.type === 'focus' ? 'border-primary/20 bg-primary/5' : 'border-green-200 bg-green-50'}`}
                >
                  <div className="flex items-center gap-2 mb-1">
                    {s.type === 'focus' ? (
                      <Clock className="w-3.5 h-3.5 text-primary" />
                    ) : (
                      <Coffee className="w-3.5 h-3.5 text-green-500" />
                    )}
                    <span className="text-sm font-medium text-gray-800">{s.type === 'focus' ? '专注' : '休息'}</span>
                    <span className="text-xs text-gray-500 ml-auto">{formatDuration(s.duration)}</span>
                  </div>
                  <div className="text-xs text-gray-400">
                    {new Date(s.startTime).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })} —{' '}
                    {new Date(s.endTime).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}
                  </div>
                  {linkedTask && (
                    <button
                      onClick={() => onNavigateToTask(linkedTask.id)}
                      className="mt-1.5 flex items-center gap-1 text-xs text-primary hover:underline max-w-full"
                      title={`跳转到：${linkedTask.title}`}
                    >
                      <CheckSquare className="w-3 h-3 flex-shrink-0" />
                      <span className="truncate">{linkedTask.title}</span>
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
