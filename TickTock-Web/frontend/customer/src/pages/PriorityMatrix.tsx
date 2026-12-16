import React, { useState, useMemo, useCallback, type Dispatch, type SetStateAction } from 'react';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  closestCenter,
  type DragStartEvent,
  type DragEndEvent,
  type DragOverEvent,
} from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy, arrayMove } from '@dnd-kit/sortable';
import { useDroppable } from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import { useTaskStore } from '../store/TaskStore';
import { useToast } from '../contexts/ToastContext';
import { Plus, Trash2, Pencil, Check, X, GripVertical } from 'lucide-react';
import type { CustomerTask as Task } from '@ticktock/shared-types/customer';

/* ─── 象限定义 ─── */
interface Quadrant {
  key: string;
  label: string;
  subtitle: string;
  bgColor: string;
  borderColor: string;
  textColor: string;
  dotColor: string;
  priority: string;
}

const QUADRANTS: Quadrant[] = [
  {
    key: 'urgent-important',
    label: '紧急且重要',
    subtitle: '立即执行',
    bgColor: 'bg-red-50',
    borderColor: 'border-red-200',
    textColor: 'text-red-700',
    dotColor: 'bg-red-500',
    priority: 'high',
  },
  {
    key: 'not-urgent-important',
    label: '重要不紧急',
    subtitle: '计划执行',
    bgColor: 'bg-amber-50',
    borderColor: 'border-amber-200',
    textColor: 'text-amber-700',
    dotColor: 'bg-amber-500',
    priority: 'medium',
  },
  {
    key: 'urgent-not-important',
    label: '紧急不重要',
    subtitle: '委托他人',
    bgColor: 'bg-blue-50',
    borderColor: 'border-blue-200',
    textColor: 'text-blue-700',
    dotColor: 'bg-blue-500',
    priority: 'low',
  },
  {
    key: 'not-urgent-not-important',
    label: '不紧急不重要',
    subtitle: '可以放弃',
    bgColor: 'bg-gray-50',
    borderColor: 'border-gray-200',
    textColor: 'text-gray-600',
    dotColor: 'bg-gray-400',
    priority: 'none',
  },
];

const PRIORITY_TO_QUADRANT: Record<string, string> = {
  high: 'urgent-important',
  medium: 'not-urgent-important',
  low: 'urgent-not-important',
  none: 'not-urgent-not-important',
};
const QUADRANT_TO_PRIORITY: Record<string, string> = {
  'urgent-important': 'high',
  'not-urgent-important': 'medium',
  'urgent-not-important': 'low',
  'not-urgent-not-important': 'none',
};

/* ─── 可拖拽卡片 ─── */
interface TaskCardProps {
  task: Task;
  textColor: string;
  onEdit: (id: string, title: string) => void;
  onDelete: (id: string) => void;
  editingTaskId: string | null;
  editValue: string;
  setEditValue: Dispatch<SetStateAction<string>>;
  onRenameSubmit: (id: string) => void;
  overlay?: boolean;
}

function TaskCard({
  task,
  textColor,
  onEdit,
  onDelete,
  editingTaskId,
  editValue,
  setEditValue,
  onRenameSubmit,
  overlay,
}: TaskCardProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging, isOver } = useSortable({ id: task.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  if (isDragging && !overlay) {
    // 原位置渲染虚框占位
    return (
      <div
        ref={setNodeRef}
        style={style}
        className="group flex items-center gap-2 bg-surface/40 rounded-lg px-3 py-2 border-2 border-dashed border-gray-300 h-10"
      />
    );
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`group flex items-center gap-2 bg-surface rounded-lg px-3 py-2 shadow-sm border ${isOver && !overlay ? 'border-primary/40' : 'border-surface hover:border-gray-200'} transition-colors ${overlay ? 'opacity-80 shadow-xl rotate-1 cursor-grabbing' : ''}`}
    >
      {editingTaskId === task.id ? (
        <input
          type="text"
          value={editValue}
          onChange={(e) => setEditValue(e.target.value)}
          autoFocus
          className="flex-1 text-sm border-none outline-none bg-transparent"
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === 'Escape') (e.target as HTMLInputElement).blur();
          }}
          onBlur={() => onRenameSubmit(task.id)}
        />
      ) : (
        <>
          <div {...attributes} {...listeners} className="cursor-grab active:cursor-grabbing touch-none flex-shrink-0">
            <GripVertical className="w-3 h-3 text-gray-300 hover:text-gray-500 transition-colors" />
          </div>
          <span className={`flex-1 text-sm truncate ${textColor}`}>{task.title}</span>
          <div className="opacity-0 group-hover:opacity-100 flex items-center gap-0.5 transition-opacity">
            <button
              onClick={() => onEdit(task.id, task.title)}
              className="p-1 text-gray-400 hover:text-primary transition-colors"
              title="重命名"
            >
              <Pencil className="w-3 h-3" />
            </button>
            <button
              onClick={() => onDelete(task.id)}
              className="p-1 text-gray-400 hover:text-error transition-colors"
              title="删除"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/* ─── 象限容器（可放入） ─── */
function QuadrantDropZone({ quadrantKey, children }: { quadrantKey: string; children: React.ReactNode }) {
  const { setNodeRef } = useDroppable({ id: quadrantKey });
  return (
    <div ref={setNodeRef} className="flex-1 overflow-y-auto px-3 pb-3 space-y-1.5 min-h-[60px]">
      {children}
    </div>
  );
}

/* ─── 主组件 ─── */
export default function PriorityMatrix() {
  const { tasks, addTask, updateTask, softDeleteTask } = useTaskStore();
  const { showToast } = useToast();

  const [addingQuadrant, setAddingQuadrant] = useState<string | null>(null);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [activeId, setActiveId] = useState<string | null>(null);

  // 每个象限内部的任务 ID 顺序（本地状态，控制显示顺序）
  const [localOrder, setLocalOrder] = useState<Record<string, string[]>>({});

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const activeTasks = useMemo(() => tasks.filter((t) => !t.deleted && !t.completed), [tasks]);

  // 每个象限的任务列表（按 localOrder 排序，store 新增/删除自动 merge）
  const quadrantTasks = useMemo(() => {
    return QUADRANTS.map((q) => {
      const storeTasks = activeTasks.filter((t) => PRIORITY_TO_QUADRANT[t.priority] === q.key);
      const order = localOrder[q.key] ?? [];
      // 保留 order 中仍存在的 id，然后把 store 里新出现的 id 追加到末尾
      const ordered = [
        ...order.filter((id) => storeTasks.some((t) => t.id === id)),
        ...storeTasks.filter((t) => !order.includes(t.id)).map((t) => t.id),
      ];
      return {
        ...q,
        taskIds: ordered,
        tasks: ordered.map((id) => storeTasks.find((t) => t.id === id)!).filter(Boolean),
      };
    });
  }, [activeTasks, localOrder]);

  // 根据 task ID 找它所在的象限 key
  const findQuadrant = useCallback(
    (taskId: string) => {
      return quadrantTasks.find((q) => q.taskIds.includes(taskId))?.key ?? null;
    },
    [quadrantTasks],
  );

  const activeTask = activeTasks.find((t) => t.id === activeId) ?? null;
  const activeQuadrant = activeId ? quadrantTasks.find((q) => q.taskIds.includes(activeId)) : null;

  /* ── DnD handlers ── */
  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(String(event.active.id));
  };

  const handleDragOver = (_event: DragOverEvent) => {
    // 不做预览移动，保持简单；cross-quadrant 在 end 一次性处理
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveId(null);
    if (!over) return;

    const activeTaskId = String(active.id);
    const overId = String(over.id);

    const sourceQuadrantKey = findQuadrant(activeTaskId);
    if (!sourceQuadrantKey) return;

    // over 可能是 task ID 或象限 key
    const targetQuadrantKey = QUADRANTS.some((q) => q.key === overId) ? overId : findQuadrant(overId);
    if (!targetQuadrantKey) return;

    if (sourceQuadrantKey === targetQuadrantKey) {
      // ── 同象限排序 ──
      const q = quadrantTasks.find((q) => q.key === sourceQuadrantKey)!;
      const oldIndex = q.taskIds.indexOf(activeTaskId);
      const newIndex = q.taskIds.indexOf(overId);
      if (oldIndex !== -1 && newIndex !== -1 && oldIndex !== newIndex) {
        setLocalOrder((prev) => ({
          ...prev,
          [sourceQuadrantKey]: arrayMove(q.taskIds, oldIndex, newIndex),
        }));
      }
    } else {
      // ── 跨象限拖拽：更新 priority ──
      const newPriority = QUADRANT_TO_PRIORITY[targetQuadrantKey];
      updateTask(activeTaskId, { priority: newPriority as 'high' | 'medium' | 'low' | 'none' });

      // 把任务从源象限 order 中移走，插入目标象限末尾
      setLocalOrder((prev) => {
        const srcOrder = (
          prev[sourceQuadrantKey] ?? quadrantTasks.find((q) => q.key === sourceQuadrantKey)!.taskIds
        ).filter((id) => id !== activeTaskId);
        const dstOrder = [
          ...(prev[targetQuadrantKey] ?? quadrantTasks.find((q) => q.key === targetQuadrantKey)!.taskIds),
          activeTaskId,
        ];
        return { ...prev, [sourceQuadrantKey]: srcOrder, [targetQuadrantKey]: dstOrder };
      });

      const targetLabel = QUADRANTS.find((q) => q.key === targetQuadrantKey)?.label;
      showToast(`已移至「${targetLabel}」`, 'success');
    }
  };

  /* ── CRUD ── */
  const handleAddTask = async (quadrantKey: string) => {
    if (!newTaskTitle.trim()) return;
    const priority = QUADRANT_TO_PRIORITY[quadrantKey] as 'high' | 'medium' | 'low' | 'none';
    const task = await addTask(newTaskTitle.trim());
    if (task) {
      await updateTask(task.id, { priority });
    }
    showToast(`已添加到「${QUADRANTS.find((q) => q.key === quadrantKey)?.label}」`, 'success');
    setNewTaskTitle('');
    setAddingQuadrant(null);
  };

  const handleRenameTask = (taskId: string) => {
    if (editValue.trim()) {
      updateTask(taskId, { title: editValue.trim() });
      showToast('任务已重命名', 'success');
    }
    setEditingTaskId(null);
    setEditValue('');
  };

  const handleDeleteTask = (taskId: string) => {
    softDeleteTask(taskId);
    showToast('任务已删除', 'info');
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
    >
      <div className="h-full bg-surface flex flex-col overflow-hidden">
        <div className="h-14 flex items-center justify-between px-6 border-b border-gray-100 flex-shrink-0">
          <h1 className="text-lg font-bold text-gray-800">优先矩阵</h1>
          <div className="text-sm text-gray-500">{activeTasks.length} 个活跃任务</div>
        </div>

        {/* 2×2 矩阵 */}
        <div className="flex-1 grid grid-cols-2 grid-rows-2 gap-3 p-4 overflow-hidden">
          {quadrantTasks.map((q) => (
            <div
              key={q.key}
              className={`${q.bgColor} ${q.borderColor} border rounded-xl flex flex-col overflow-hidden`}
            >
              {/* 象限头 */}
              <div className="flex items-center justify-between px-4 py-3 flex-shrink-0">
                <div>
                  <div className="flex items-center gap-2">
                    <div className={`w-2.5 h-2.5 rounded-full ${q.dotColor}`} />
                    <span className={`text-sm font-bold ${q.textColor}`}>{q.label}</span>
                  </div>
                  <div className="text-xs text-gray-500 mt-0.5 ml-[18px]">
                    {q.subtitle} · {q.tasks.length} 项
                  </div>
                </div>
                <button
                  onClick={() => {
                    setAddingQuadrant(q.key);
                    setNewTaskTitle('');
                  }}
                  className={`p-1.5 ${q.textColor} opacity-60 hover:opacity-100 hover:bg-surface/50 rounded-lg transition-all`}
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              {/* 任务列表（可拖拽区） */}
              <SortableContext items={q.taskIds} strategy={verticalListSortingStrategy}>
                <QuadrantDropZone quadrantKey={q.key}>
                  {/* 添加输入 */}
                  {addingQuadrant === q.key && (
                    <div className="flex items-center gap-1.5 bg-surface rounded-lg px-3 py-2 shadow-sm border border-gray-200">
                      <input
                        type="text"
                        value={newTaskTitle}
                        onChange={(e) => setNewTaskTitle(e.target.value)}
                        placeholder="输入任务名..."
                        autoFocus
                        className="flex-1 text-sm border-none outline-none bg-transparent"
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleAddTask(q.key);
                          if (e.key === 'Escape') setAddingQuadrant(null);
                        }}
                      />
                      <button
                        onClick={() => handleAddTask(q.key)}
                        className="p-0.5 text-success hover:bg-success/10 rounded"
                      >
                        <Check className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => setAddingQuadrant(null)}
                        className="p-0.5 text-gray-400 hover:text-gray-600"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  )}

                  {q.tasks.map((t) => (
                    <React.Fragment key={t.id}>
                      <TaskCard
                        task={t}
                        textColor={q.textColor}
                        onEdit={(id, title) => {
                          setEditingTaskId(id);
                          setEditValue(title);
                        }}
                        onDelete={handleDeleteTask}
                        editingTaskId={editingTaskId}
                        editValue={editValue}
                        setEditValue={setEditValue}
                        onRenameSubmit={handleRenameTask}
                      />
                    </React.Fragment>
                  ))}

                  {q.tasks.length === 0 && addingQuadrant !== q.key && (
                    <div className="text-center text-xs text-gray-400 py-4">拖入或点击 + 添加任务</div>
                  )}
                </QuadrantDropZone>
              </SortableContext>
            </div>
          ))}
        </div>
      </div>

      {/* ── 拖拽跟手卡片 ── */}
      <DragOverlay>
        {activeTask && activeQuadrant ? (
          <TaskCard
            task={activeTask}
            textColor={activeQuadrant.textColor}
            onEdit={() => {}}
            onDelete={() => {}}
            editingTaskId={null}
            editValue=""
            setEditValue={() => {}}
            onRenameSubmit={() => {}}
            overlay
          />
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
