import React, { useEffect, useState, useMemo, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useToast } from '../contexts/ToastContext';
import { useTaskStore } from '../store/TaskStore';
import type { CustomerTask as Task } from '@ticktock/shared-types/customer';
import {
  Check,
  Calendar,
  Flag,
  Plus,
  Filter,
  ChevronLeft,
  Trash2,
  RotateCcw,
  AlertTriangle,
  ArrowDownAZ,
  ArrowUpDown,
  Clock,
  List,
  Eye,
  EyeOff,
} from 'lucide-react';

interface ListPanelProps {
  isVisible: boolean;
  setIsVisible: (val: boolean) => void;
  width: number;
  activeCategory: string;
  onTaskSelect: (id: string) => void;
  selectedTaskId: string | null;
}

type SortMode = 'default' | 'date' | 'priority' | 'name';

const CATEGORY_LABELS: Record<string, string> = {
  all: '全部任务',
  today: '今日待办',
  done: '已完成',
  trash: '垃圾桶',
};

const SORT_OPTIONS: { value: SortMode; label: string; icon: any }[] = [
  { value: 'default', label: '默认排序', icon: ArrowUpDown },
  { value: 'date', label: '按日期', icon: Clock },
  { value: 'priority', label: '按优先级', icon: Flag },
  { value: 'name', label: '按名称', icon: ArrowDownAZ },
];

const PRIORITY_ORDER: Record<string, number> = { high: 0, medium: 1, low: 2, none: 3 };

export default function ListPanel({
  isVisible,
  setIsVisible,
  width,
  activeCategory,
  onTaskSelect,
  selectedTaskId,
}: ListPanelProps) {
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('default');
  const [showSortMenu, setShowSortMenu] = useState(false);
  const [showCompleted, setShowCompleted] = useState(true);
  const [fadingTasks, setFadingTasks] = useState<Set<string>>(new Set());
  const scrollRef = useRef<HTMLDivElement>(null);
  const { showToast } = useToast();
  const {
    tasks,
    groups,
    addTask,
    toggleComplete,
    softDeleteTask,
    restoreTask,
    permanentDeleteTask,
    emptyTrash,
    getTasksByFilter,
    addNotification,
  } = useTaskStore();

  const filteredTasks = useMemo(() => {
    let result = getTasksByFilter(activeCategory);
    if (!showCompleted && activeCategory !== 'done' && activeCategory !== 'trash') {
      result = result.filter((t) => !t.completed);
    }
    switch (sortMode) {
      case 'date':
        result = [...result].sort((a, b) => (a.date || 'z').localeCompare(b.date || 'z'));
        break;
      case 'priority':
        result = [...result].sort((a, b) => (PRIORITY_ORDER[a.priority] ?? 3) - (PRIORITY_ORDER[b.priority] ?? 3));
        break;
      case 'name':
        result = [...result].sort((a, b) => a.title.localeCompare(b.title, 'zh-CN'));
        break;
    }
    return result;
  }, [activeCategory, getTasksByFilter, sortMode, showCompleted]);

  const virtualizer = useVirtualizer({
    count: filteredTasks.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 64,
    overscan: 10,
  });

  const totalUncompleted= tasks.filter((t) => !t.completed && !t.deleted).length;
  const totalCompleted = tasks.filter((t) => t.completed && !t.deleted).length;
  const categoryLabel =
    CATEGORY_LABELS[activeCategory] ||
    (activeCategory.startsWith('tag:') ? `# ${activeCategory.slice(4)}` : null) ||
    groups.find((g) => g.id === activeCategory)?.label ||
    '任务';
  const isTrash = activeCategory === 'trash';
  const isTagView = activeCategory.startsWith('tag:');

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newTaskTitle.trim()) {
      const group =
        !['all', 'today', 'done', 'trash'].includes(activeCategory) && !activeCategory.startsWith('tag:')
          ? activeCategory
          : '';
      const newTask = await addTask(newTaskTitle.trim(), group);
      if (!newTask) return;
      addNotification(`创建了任务「${newTaskTitle.trim()}」`, 'success');
      showToast(`已添加任务：${newTaskTitle.trim()}`, 'success');
      setNewTaskTitle('');
      onTaskSelect(newTask.id);
    }
  };

  const handleToggleComplete = (e: React.MouseEvent, task: Task) => {
    e.stopPropagation();
    if (!task.completed) {
      setFadingTasks((prev) => new Set(prev).add(task.id));
      toggleComplete(task.id);
      showToast('已完成任务 ✓', 'success');
      setTimeout(() => {
        setFadingTasks((prev) => {
          const next = new Set(prev);
          next.delete(task.id);
          return next;
        });
      }, 1500);
    } else {
      toggleComplete(task.id);
      showToast('已取消完成', 'info');
    }
  };

  const handleSoftDelete = (e: React.MouseEvent, taskId: string, title: string) => {
    e.stopPropagation();
    softDeleteTask(taskId);
    addNotification(`删除了任务「${title}」`, 'info');
    showToast('已移至垃圾桶', 'info');
  };

  const handleRestore = (e: React.MouseEvent, taskId: string, title: string) => {
    e.stopPropagation();
    restoreTask(taskId);
    addNotification(`恢复了任务「${title}」`, 'success');
    showToast('已恢复任务', 'success');
  };

  const handlePermanentDelete = (e: React.MouseEvent, taskId: string) => {
    e.stopPropagation();
    permanentDeleteTask(taskId);
    showToast('已永久删除', 'info');
  };

  const handleEmptyTrash = () => {
    emptyTrash();
    showToast('垃圾桶已清空', 'success');
  };

  const priorityColor = (p: string) => {
    if (p === 'high') return 'text-error';
    if (p === 'medium') return 'text-warning';
    if (p === 'low') return 'text-primary';
    return '';
  };

  const dateLabel = (date: string, completed?: boolean) => {
    if (!date) return { text: '', overdue: false };
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    const tomorrowStr = new Date(now.getTime() + 86400000).toISOString().slice(0, 10);
    if (date === todayStr) return { text: '今天', overdue: false };
    if (date === tomorrowStr) return { text: '明天', overdue: false };
    if (date < todayStr && !completed) return { text: `⚠ ${date}`, overdue: true };
    return { text: date, overdue: false };
  };

  if (!isVisible) {
    return (
      <div className="h-full w-16 bg-surface border-r border-gray-200 flex flex-col items-center py-4 gap-1 flex-shrink-0">
        <button
          onClick={() => setIsVisible(true)}
          className="p-2.5 text-gray-400 hover:text-primary hover:bg-primary/10 rounded-xl transition-all duration-200 active:scale-95"
          title="展开任务列表"
        >
          <List className="w-5 h-5" />
        </button>
      </div>
    );
  }

  return (
    <div
      style={{ width }}
      className="h-full bg-surface border-r border-gray-200 flex flex-col flex-shrink-0 overflow-hidden"
    >
      {/* 顶栏 */}
      <div className="h-14 flex items-center justify-between px-4 border-b border-gray-100 flex-shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-semibold text-gray-800 text-lg truncate">{categoryLabel}</span>
          {!isTrash && (
            <span className="text-xs font-medium text-gray-400 bg-gray-100 px-2 py-0.5 rounded-full whitespace-nowrap">
              {totalUncompleted} · {totalCompleted}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1 flex-shrink-0">
          {!isTrash && activeCategory !== 'done' && (
            <button
              onClick={() => setShowCompleted(!showCompleted)}
              className={`p-1.5 rounded-md transition-colors active:scale-95 ${showCompleted ? 'text-gray-400 hover:text-gray-600 hover:bg-gray-100' : 'text-primary bg-primary/10'}`}
              title={showCompleted ? '隐藏已完成' : '显示已完成'}
            >
              {showCompleted ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
            </button>
          )}
          <div className="relative">
            <button
              onClick={() => setShowSortMenu(!showSortMenu)}
              className="p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-md transition-colors active:scale-95"
              title="排序"
            >
              <Filter className="w-4 h-4" />
            </button>
            {showSortMenu && (
              <div className="absolute top-full right-0 mt-1 bg-surface border border-gray-200 rounded-lg shadow-lg py-1 z-20 min-w-[120px]">
                {SORT_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    onClick={() => {
                      setSortMode(opt.value);
                      setShowSortMenu(false);
                    }}
                    className={`w-full flex items-center gap-2 px-3 py-1.5 text-sm hover:bg-gray-50 ${sortMode === opt.value ? 'bg-primary/5 text-primary' : 'text-gray-700'}`}
                  >
                    <opt.icon className="w-3.5 h-3.5" /> {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>
          {isTrash && filteredTasks.length > 0 && (
            <button
              onClick={handleEmptyTrash}
              className="p-1.5 text-gray-400 hover:text-error hover:bg-error/10 rounded-md transition-colors active:scale-95"
              title="清空垃圾桶"
            >
              <AlertTriangle className="w-4 h-4" />
            </button>
          )}
          <button
            onClick={() => setIsVisible(false)}
            className="p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-md transition-colors active:scale-95 ml-1"
            title="收起"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* 添加任务 */}
      {!isTrash && activeCategory !== 'done' && (
        <div className="px-3 py-3 border-b border-gray-100 flex-shrink-0">
          <form onSubmit={handleAddTask} className="relative flex items-center">
            <button type="submit" className="absolute left-3 text-gray-400 hover:text-primary transition-colors">
              <Plus className="w-4 h-4" />
            </button>
            <input
              type="text"
              value={newTaskTitle}
              onChange={(e) => setNewTaskTitle(e.target.value)}
              placeholder="添加任务，回车保存"
              className="w-full pl-9 pr-4 py-2.5 bg-gray-50 border-none rounded-lg text-sm focus:ring-2 focus:ring-primary/20 focus:bg-surface transition-all outline-none"
            />
          </form>
        </div>
      )}

      {/* 任务列表 — 虚拟滚动 */}
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto p-2"
        onClick={() => setShowSortMenu(false)}
        style={{ scrollbarWidth: 'none' }}
      >
        {filteredTasks.length === 0 ? (
          <div className="text-center text-gray-400 text-xs py-6">{isTrash ? '垃圾桶是空的' : '暂无任务'}</div>
        ) : (
          <div
            style={{ height: `${virtualizer.getTotalSize()}px`, width: '100%', position: 'relative' }}
          >
            {virtualizer.getVirtualItems().map((virtualRow) => {
              const task = filteredTasks[virtualRow.index];
              if (!task) return null;
              const isFading = fadingTasks.has(task.id);
              return (
                <div
                  key={task.id}
                  data-index={virtualRow.index}
                  ref={virtualizer.measureElement}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    transform: `translateY(${virtualRow.start}px)`,
                  }}
                >
                  <div
                    onClick={() => !isTrash && onTaskSelect(task.id)}
                    className={`group flex items-start gap-3 p-2.5 rounded-lg transition-colors border border-transparent ${
                      isTrash ? 'cursor-default' : 'cursor-pointer'
                    } ${selectedTaskId === task.id ? 'bg-primary/5 border-primary/20 shadow-sm' : 'hover:bg-gray-50 hover:border-gray-200'}`}
                    style={{ opacity: isFading ? 0.35 : task.completed ? 0.5 : 1 }}
                  >
                    {!isTrash && (
                      <button
                        onClick={(e) => handleToggleComplete(e, task)}
                        className={`mt-0.5 flex-shrink-0 w-5 h-5 rounded-full border-2 flex items-center justify-center transition-all active:scale-90 ${
                          task.completed
                            ? 'border-success bg-success text-white'
                            : 'border-gray-300 hover:border-primary hover:bg-primary/10'
                        }`}
                      >
                        {task.completed && <Check className="w-3 h-3" />}
                      </button>
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1">
                        {task.pinned && <span className="text-xs text-warning">📌</span>}
                        <p
                          className={`text-sm font-medium truncate ${task.completed || task.deleted ? 'text-gray-400 line-through' : 'text-gray-800'}`}
                        >
                          {task.title}
                        </p>
                      </div>
                      <div className="flex items-center gap-3 mt-1.5">
                        {task.date &&
                          (() => {
                            const dl = dateLabel(task.date, task.completed);
                            return (
                              <div
                                className={`flex items-center gap-1 text-xs ${dl.overdue ? 'text-error font-medium' : dl.text === '今天' ? 'text-warning font-medium' : 'text-gray-400'}`}
                              >
                                <Calendar className="w-3 h-3" />
                                {dl.text}
                              </div>
                            );
                          })()}
                        {task.priority !== 'none' && (
                          <div className={`flex items-center gap-1 text-xs ${priorityColor(task.priority)}`}>
                            <Flag className="w-3 h-3" />
                          </div>
                        )}
                        {task.subtasks.length > 0 && (
                          <span className="text-xs text-gray-400">
                            {task.subtasks.filter((s) => s.completed).length}/{task.subtasks.length}
                          </span>
                        )}
                        {task.tags.length > 0 && <span className="text-xs text-gray-400">#{task.tags[0]}</span>}
                      </div>
                    </div>
                    <div className="opacity-0 group-hover:opacity-100 flex gap-0.5 transition-opacity flex-shrink-0">
                      {isTrash ? (
                        <>
                          <button
                            onClick={(e) => handleRestore(e, task.id, task.title)}
                            className="p-1 text-gray-400 hover:text-success transition-colors active:scale-95"
                            title="恢复"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={(e) => handlePermanentDelete(e, task.id)}
                            className="p-1 text-gray-400 hover:text-error transition-colors active:scale-95"
                            title="永久删除"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      ) : (
                        <button
                          onClick={(e) => handleSoftDelete(e, task.id, task.title)}
                          className="p-1 text-gray-400 hover:text-error transition-colors active:scale-95"
                          title="删除"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
