import React, { useState, useMemo, useRef, useEffect } from 'react';
import { ChevronLeft, ChevronRight, Plus, X } from 'lucide-react';
import { useTaskStore } from '../store/TaskStore';

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

interface CalendarViewProps {
  onNavigateToTask: (taskId: string) => void;
}

export default function CalendarView({ onNavigateToTask }: CalendarViewProps) {
  const today = new Date();
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());
  const [selectedDate, setSelectedDate] = useState(today.toISOString().slice(0, 10));
  const { tasks, addTask, updateTask } = useTaskStore();

  // ── 快速新建弹窗 ──
  const [showAddModal, setShowAddModal] = useState(false);
  const [addTitle, setAddTitle] = useState('');
  const addInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (showAddModal) {
      setTimeout(() => addInputRef.current?.focus(), 50);
    }
  }, [showAddModal]);

  const todayStr = today.toISOString().slice(0, 10);
  const monthLabel = `${viewYear}年${viewMonth + 1}月`;

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else setViewMonth((m) => m - 1);
  };
  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else setViewMonth((m) => m + 1);
  };
  const goToday = () => {
    setViewYear(today.getFullYear());
    setViewMonth(today.getMonth());
    setSelectedDate(todayStr);
  };

  const days = useMemo(() => {
    const first = new Date(viewYear, viewMonth, 1);
    const startDay = first.getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const prevDays = new Date(viewYear, viewMonth, 0).getDate();
    const cells: { day: number; date: string; inMonth: boolean; isToday: boolean }[] = [];

    for (let i = startDay - 1; i >= 0; i--) {
      const d = prevDays - i;
      const m = viewMonth === 0 ? 11 : viewMonth - 1;
      const y = viewMonth === 0 ? viewYear - 1 : viewYear;
      const date = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ day: d, date, inMonth: false, isToday: date === todayStr });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const date = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ day: d, date, inMonth: true, isToday: date === todayStr });
    }
    const remaining = 42 - cells.length;
    for (let d = 1; d <= remaining; d++) {
      const m = viewMonth === 11 ? 0 : viewMonth + 1;
      const y = viewMonth === 11 ? viewYear + 1 : viewYear;
      const date = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ day: d, date, inMonth: false, isToday: date === todayStr });
    }
    return cells;
  }, [viewYear, viewMonth, todayStr]);

  const tasksByDate = useMemo(() => {
    const map: Record<string, typeof tasks> = {};
    tasks
      .filter((t) => !t.deleted && t.date)
      .forEach((t) => {
        if (!map[t.date]) map[t.date] = [];
        map[t.date].push(t);
      });
    return map;
  }, [tasks]);

  const selectedTasks = useMemo(() => tasksByDate[selectedDate] || [], [tasksByDate, selectedDate]);

  const priorityColor = (p: string) => {
    if (p === 'high') return 'bg-red-500';
    if (p === 'medium') return 'bg-amber-500';
    if (p === 'low') return 'bg-blue-500';
    return 'bg-gray-400';
  };

  const handleQuickAdd = async () => {
    if (!addTitle.trim()) return;
    const newTask = await addTask(addTitle.trim());
    if (newTask) {
      await updateTask(newTask.id, { date: selectedDate });
    }
    setAddTitle('');
    setShowAddModal(false);
  };

  const openAddModal = (date: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedDate(date);
    setShowAddModal(true);
  };

  return (
    <div className="h-full bg-surface flex flex-col overflow-hidden">
      {/* 顶栏 */}
      <div className="h-14 flex items-center justify-between px-6 border-b border-gray-100 flex-shrink-0">
        <div className="flex items-center gap-3">
          <h1 className="text-lg font-bold text-gray-800">时光日历</h1>
          <div className="flex items-center gap-1 bg-gray-100 rounded-lg p-0.5">
            <button
              onClick={prevMonth}
              className="p-1.5 text-gray-500 hover:text-gray-800 hover:bg-surface rounded-md transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              onClick={goToday}
              className="px-3 py-1 text-sm font-semibold text-gray-700 hover:text-primary transition-colors min-w-[100px] text-center"
            >
              {monthLabel}
            </button>
            <button
              onClick={nextMonth}
              className="p-1.5 text-gray-500 hover:text-gray-800 hover:bg-surface rounded-md transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
        <div className="text-sm text-gray-500">{selectedTasks.length} 个任务</div>
      </div>

      <div className="flex-1 flex overflow-hidden">
        {/* 日历主体 */}
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* 星期头 */}
          <div className="grid grid-cols-7 border-b border-gray-100 flex-shrink-0">
            {WEEKDAYS.map((w) => (
              <div
                key={w}
                className="text-center text-xs font-semibold text-gray-500 py-2 border-r border-gray-50 last:border-r-0"
              >
                {w}
              </div>
            ))}
          </div>

          {/* 日期格 */}
          <div className="flex-1 grid grid-cols-7 grid-rows-6 overflow-hidden">
            {days.map((cell, i) => {
              const dayTasks = tasksByDate[cell.date] || [];
              const isSelected = cell.date === selectedDate;
              return (
                <div
                  key={i}
                  onClick={() => setSelectedDate(cell.date)}
                  className={`border-r border-b border-gray-50 last:border-r-0 p-1 cursor-pointer overflow-hidden transition-colors group relative ${isSelected ? 'bg-primary/5' : 'hover:bg-gray-50'} ${!cell.inMonth ? 'bg-gray-100/40 text-gray-400' : ''}`}
                >
                  <div className="flex items-center justify-between mb-0.5">
                    <span
                      className={`text-xs w-6 h-6 flex items-center justify-center rounded-full font-medium ${cell.isToday ? 'bg-primary text-white' : isSelected && cell.inMonth ? 'text-primary font-bold' : 'text-gray-700'}`}
                    >
                      {cell.day}
                    </span>
                    {/* 悬浮添加按钮 */}
                    <button
                      onClick={(e) => openAddModal(cell.date, e)}
                      className="opacity-0 group-hover:opacity-100 p-0.5 text-gray-400 hover:text-primary transition-opacity rounded"
                      title={`在 ${cell.date} 新建任务`}
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                  {/* 任务列表 */}
                  <div className="space-y-0.5 overflow-y-auto max-h-[calc(100%-24px)] pr-0.5 scrollbar-thin">
                    {dayTasks.slice(0, 5).map((t) => (
                      <button
                        key={t.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          onNavigateToTask(t.id);
                        }}
                        className={`w-full flex items-center gap-1 px-1 py-0.5 rounded text-xs truncate text-left hover:bg-primary/10 transition-colors ${t.completed ? 'text-gray-400 line-through' : 'text-gray-700'}`}
                      >
                        <div className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${priorityColor(t.priority)}`} />
                        <span className="truncate">{t.title}</span>
                      </button>
                    ))}
                    {dayTasks.length > 5 && (
                      <div className="text-xs text-gray-400 px-1">+{dayTasks.length - 5} 更多</div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* 右侧选中日期详情 */}
        <div className="w-64 border-l border-gray-100 flex flex-col overflow-hidden flex-shrink-0">
          <div className="p-4 border-b border-gray-100 flex-shrink-0">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-lg font-bold text-gray-800">
                  {selectedDate === todayStr ? '今天' : selectedDate}
                </div>
                <div className="text-sm text-gray-500 mt-0.5">{selectedTasks.length} 个任务</div>
              </div>
              <button
                onClick={() => setShowAddModal(true)}
                className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-primary bg-primary/10 hover:bg-primary/20 rounded-lg transition-colors active:scale-95"
              >
                <Plus className="w-3.5 h-3.5" /> 新建
              </button>
            </div>
          </div>
          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            {selectedTasks.length === 0 ? (
              <div className="text-center text-gray-400 text-sm py-8">暂无任务</div>
            ) : (
              selectedTasks.map((t) => (
                <button
                  key={t.id}
                  onClick={() => onNavigateToTask(t.id)}
                  className={`w-full p-3 bg-surface rounded-lg border border-gray-100 shadow-sm text-left hover:border-primary/30 hover:shadow-md transition-all ${t.completed ? 'opacity-50' : ''}`}
                >
                  <div className="flex items-center gap-2">
                    <div className={`w-2 h-2 rounded-full flex-shrink-0 ${priorityColor(t.priority)}`} />
                    <span
                      className={`text-sm font-medium truncate ${t.completed ? 'line-through text-gray-400' : 'text-gray-800'}`}
                    >
                      {t.title}
                    </span>
                  </div>
                  {t.subtasks.length > 0 && (
                    <div className="mt-1.5 text-xs text-gray-500 text-left ml-4">
                      子任务 {t.subtasks.filter((s) => s.completed).length}/{t.subtasks.length}
                    </div>
                  )}
                </button>
              ))
            )}
          </div>
        </div>
      </div>

      {/* ── 快速新建任务弹窗 ── */}
      {showAddModal && (
        <div
          className="fixed inset-0 bg-black/30 z-50 flex items-center justify-center"
          onClick={() => {
            setShowAddModal(false);
            setAddTitle('');
          }}
        >
          <div className="bg-surface rounded-2xl shadow-2xl w-full max-w-sm p-6" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-semibold text-gray-800">新建任务</h3>
              <button
                onClick={() => {
                  setShowAddModal(false);
                  setAddTitle('');
                }}
                className="p-1 text-gray-400 hover:text-gray-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-gray-400 mb-3">截止日：{selectedDate === todayStr ? '今天' : selectedDate}</p>
            <input
              ref={addInputRef}
              type="text"
              value={addTitle}
              onChange={(e) => setAddTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleQuickAdd();
                if (e.key === 'Escape') {
                  setShowAddModal(false);
                  setAddTitle('');
                }
              }}
              placeholder="输入任务名称..."
              className="w-full px-4 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary mb-4"
            />
            <div className="flex gap-2">
              <button
                onClick={handleQuickAdd}
                disabled={!addTitle.trim()}
                className="flex-1 py-2 bg-primary text-white text-sm font-medium rounded-xl hover:bg-primary/90 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                创建
              </button>
              <button
                onClick={() => {
                  setShowAddModal(false);
                  setAddTitle('');
                }}
                className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-xl transition-colors"
              >
                取消
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
