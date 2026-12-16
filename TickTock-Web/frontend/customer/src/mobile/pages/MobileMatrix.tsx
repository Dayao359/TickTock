import { tr } from '../language';
import { useMemo, useState, type CSSProperties } from 'react';
import { DrawerIcon } from '../components/DrawerIcon';
import { useTaskStore } from '../../store/TaskStore';
import type { CustomerTask as Task, Priority } from '@ticktock/shared-types/customer';

interface MobileMatrixProps {
  onCreate: (priority: Priority, source: HTMLElement) => void;
  onOpenTask: (taskId: string, source?: HTMLElement) => void;
}

const QUADRANTS = [
  { key: 'q1', label: '紧急且重要', subtitle: '立即去做', priority: 'high', color: '#EF4444', background: '#FEF2F2' },
  { key: 'q2', label: '重要不紧急', subtitle: '计划去做', priority: 'medium', color: '#F59E0B', background: '#FFFBEB' },
  { key: 'q3', label: '紧急不重要', subtitle: '交给别人', priority: 'low', color: '#3B82F6', background: '#EFF6FF' },
  { key: 'q4', label: '不紧急不重要', subtitle: '可以放弃', priority: 'none', color: '#9CA3AF', background: '#F3F4F6' },
] as const;

// Older Android backups can carry the quadrant in a reserved tag.
function quadrantOf(task: Task) {
  if (!task.priority || task.priority === 'none') {
    const tag = task.tags?.find((value) => value.startsWith('_quadrant:'));
    return QUADRANTS.find((q) => '_quadrant:' + q.key === tag)?.key || 'q4';
  }
  return QUADRANTS.find((q) => q.priority === task.priority)?.key || 'q4';
}

export default function MobileMatrix({ onOpenTask, onCreate }: MobileMatrixProps) {
  const { tasks, toggleComplete } = useTaskStore();
  const [expanded, setExpanded] = useState<string[]>([]);
  const activeTasks = useMemo(() => tasks.filter((task) => !task.deleted), [tasks]);

  return (
    <div className="min-h-full bg-app-bg pb-28">
      <main className="matrix-sections">
        {QUADRANTS.map((q) => {
          const items = activeTasks.filter((task) => quadrantOf(task) === q.key);
          const open = expanded.includes(q.key);
          return (
            <section key={q.key}>
              <div
                className="matrix-section-header"
                style={{ '--quadrant-bg': q.background, color: q.color } as CSSProperties}
              >
                <button
                  className="matrix-toggle"
                  aria-label={tr(q.label)}
                  aria-expanded={open}
                  aria-controls={'matrix-' + q.key}
                  onClick={() => setExpanded((prev) => (open ? prev.filter((key) => key !== q.key) : [...prev, q.key]))}
                >
                  <span className="matrix-dot" />
                  <span>
                    <strong>{tr(q.label)}</strong>
                    <small>
                      {tr(q.subtitle)} ({items.length})
                    </small>
                  </span>
                  <span className="matrix-chevron"><DrawerIcon name="chevron-down" size={20} /></span>
                </button>
                <button
                  type="button"
                  className="matrix-add"
                  onClick={(e) => onCreate(q.priority, e.currentTarget)}
                  aria-label={tr('在{0}中添加任务', tr(q.label))}
                >
                  <DrawerIcon name="add" size={22} />
                </button>
              </div>
              <div className="matrix-reveal" data-open={open} inert={!open} aria-hidden={!open} id={'matrix-' + q.key}>
                <div>
                  <div className="matrix-rows">
                    {items.length === 0 && <p>{tr('暂无任务')}</p>}
                    {items.map((task) => (
                      <div key={task.id} className="matrix-task-row">
                        <button
                          type="button"
                          role="checkbox"
                          aria-label={tr('完成状态') + ' ' + task.title}
                          aria-checked={task.completed}
                          onClick={() => toggleComplete(task.id)}
                          style={{ color: task.completed ? q.color : undefined }}
                        >
                          <DrawerIcon name={task.completed ? 'checkmark-circle' : 'ellipse-outline'} size={22} />
                        </button>
                        <button
                          data-done={task.completed}
                          className="matrix-task-title"
                          onClick={(e) => onOpenTask(task.id, e.currentTarget)}
                        >
                          {task.title}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </section>
          );
        })}
      </main>
    </div>
  );
}
