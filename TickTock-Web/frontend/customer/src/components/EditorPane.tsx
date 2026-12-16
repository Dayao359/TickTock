import React, { useState, useEffect, useRef, useCallback, startTransition } from 'react';
import DOMPurify from 'dompurify';
import { motion, AnimatePresence } from 'motion/react';
import { useToast } from '../contexts/ToastContext';
import { useTaskStore } from '../store/TaskStore';
import { useIsMobile } from '../hooks/useIsMobile';
import DatePicker from './DatePicker';
import type { Priority, RepeatRule } from '@ticktock/shared-types/common';

const PURIFY_CONFIG = {
  FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover', 'onfocus', 'onblur'],
  FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'form'],
  ALLOW_DATA_ATTR: false,
};
import {
  ArrowUpToLine,
  Calendar,
  Flag,
  Folder,
  CheckCircle2,
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Heading1,
  Heading2,
  Heading3,
  Quote,
  Code,
  List,
  ListOrdered,
  CheckSquare,
  Table,
  Link,
  Image,
  Highlighter,
  Eraser,
  Plus,
  Bell,
  Repeat,
  Tag,
  Check,
  Trash2,
  X,
  Maximize2,
  Minimize2,
} from 'lucide-react';

interface EditorPaneProps {
  taskId: string;
  draftStore?: Pick<ReturnType<typeof useTaskStore>, 'tasks' | 'groups' | 'updateTask' | 'toggleComplete' | 'togglePin' | 'addSubtask' | 'toggleSubtask' | 'deleteSubtask' | 'addNotification'>;
  onClose: () => void;
}

const PRIORITY_OPTIONS: { value: Priority; label: string; color: string }[] = [
  { value: 'high', label: '紧急', color: 'text-error' },
  { value: 'medium', label: '中等', color: 'text-warning' },
  { value: 'low', label: '一般', color: 'text-primary' },
  { value: 'none', label: '无', color: 'text-gray-400' },
];

const REPEAT_OPTIONS: { value: RepeatRule; label: string }[] = [
  { value: 'none', label: '不重复' },
  { value: 'daily', label: '每天' },
  { value: 'weekday', label: '工作日' },
  { value: 'weekly', label: '每周' },
  { value: 'monthly', label: '每月' },
];

export default function EditorPane({ taskId, onClose, draftStore }: EditorPaneProps) {
  const mobile = useIsMobile();
  const { showToast } = useToast();
  const savedStore = useTaskStore();
  const {
    tasks,
    updateTask,
    toggleComplete,
    togglePin,
    addSubtask,
    toggleSubtask,
    deleteSubtask,
    groups,
    addNotification,
  } = draftStore ?? savedStore;

  // 从 store 里实时获取 task（解决 state sync 问题）
  const task = tasks.find((t) => t.id === taskId);

  const [title, setTitle] = useState('');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showPriorityPicker, setShowPriorityPicker] = useState(false);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showGroupPicker, setShowGroupPicker] = useState(false);
  const [showRepeatPicker, setShowRepeatPicker] = useState(false);
  const [showReminderPicker, setShowReminderPicker] = useState(false);
  const [showTagInput, setShowTagInput] = useState(false);
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
  const [newTag, setNewTag] = useState('');
  const [reminderValue, setReminderValue] = useState('');
  const titleInput = useRef<HTMLInputElement>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const editorWrapRef = useRef<HTMLDivElement>(null);
  const titleSaveRef = useRef<number | null>(null);
  const contentSaveRef = useRef<number | null>(null);
  const pendingTitleRef = useRef<{ id: string; title: string } | null>(null);
  const pendingContentRef = useRef<{ id: string; content: string } | null>(null);
  const lastTaskId = useRef<string>('');

  // 初始化编辑器内容（仅在 taskId 变化时）
  useEffect(() => {
    if (task && editorRef.current && lastTaskId.current !== task.id) {
      // 切换任务前 flush 上一个任务的待保存内容
      if (titleSaveRef.current) clearTimeout(titleSaveRef.current);
      if (contentSaveRef.current) clearTimeout(contentSaveRef.current);
      if (pendingTitleRef.current) {
        updateTask(pendingTitleRef.current.id, { title: pendingTitleRef.current.title });
        pendingTitleRef.current = null;
      }
      if (pendingContentRef.current) {
        updateTask(pendingContentRef.current.id, { content: pendingContentRef.current.content });
        pendingContentRef.current = null;
      }

      startTransition(() => {
        setTitle(task.title);
        setReminderValue(task.reminder || '');
      });
      editorRef.current.innerHTML = DOMPurify.sanitize(task.content || '', PURIFY_CONFIG);
      lastTaskId.current = task.id;
    }
  }, [task?.id]);

  // Mirror changes from another device without disturbing active or debounced inputs.
  useEffect(() => {
    if (!task || draftStore || lastTaskId.current !== task.id) return;
    if (!pendingTitleRef.current && document.activeElement !== titleInput.current) {
      startTransition(() => setTitle(task.title));
    }
    const editor = editorRef.current;
    if (editor && !pendingContentRef.current && !editor.contains(document.activeElement)) {
      const html = DOMPurify.sanitize(task.content || '', PURIFY_CONFIG);
      if (editor.innerHTML !== html) editor.innerHTML = html;
    }
  }, [task, draftStore]);

  // 组件卸载时 flush 未保存的内容
  useEffect(() => {
    return () => {
      if (titleSaveRef.current) clearTimeout(titleSaveRef.current);
      if (contentSaveRef.current) clearTimeout(contentSaveRef.current);
      if (pendingTitleRef.current) {
        updateTask(pendingTitleRef.current.id, { title: pendingTitleRef.current.title });
      }
      if (pendingContentRef.current) {
        updateTask(pendingContentRef.current.id, { content: pendingContentRef.current.content });
      }
    };
  }, []);

  const closeAllPickers = () => {
    setShowPriorityPicker(false);
    setShowDatePicker(false);
    setShowGroupPicker(false);
    setShowRepeatPicker(false);
    setShowReminderPicker(false);
  };

  const debouncedSaveTitle = useCallback(
    (val: string) => {
      if (titleSaveRef.current) clearTimeout(titleSaveRef.current);
      if (draftStore) { void updateTask(taskId, { title: val }); return; }
      pendingTitleRef.current = { id: taskId, title: val };
      titleSaveRef.current = window.setTimeout(() => {
        updateTask(taskId, { title: val });
        pendingTitleRef.current = null;
      }, 500);
    },
    [draftStore, taskId, updateTask],
  );

  const debouncedSaveContent = useCallback(() => {
    if (contentSaveRef.current) clearTimeout(contentSaveRef.current);
    if (editorRef.current) {
      const content = DOMPurify.sanitize(editorRef.current.innerHTML, PURIFY_CONFIG);
      if (draftStore) { void updateTask(taskId, { content }); return; }
      pendingContentRef.current = { id: taskId, content };
      contentSaveRef.current = window.setTimeout(() => {
        updateTask(taskId, { content });
        pendingContentRef.current = null;
      }, 500);
    }
  }, [draftStore, taskId, updateTask]);

  const handleTitleChange = (val: string) => {
    setTitle(val);
    debouncedSaveTitle(val);
  };

  /* ─── 富文本命令 ─── */
  const exec = (cmd: string, value?: string) => {
    editorRef.current?.focus();
    document.execCommand(cmd, false, value);
    debouncedSaveContent();
  };

  const formatActions: Record<string, () => void> = {
    加粗: () => exec('bold'),
    斜体: () => exec('italic'),
    下划线: () => exec('underline'),
    删除线: () => exec('strikeThrough'),
    H1: () => exec('formatBlock', 'h1'),
    H2: () => exec('formatBlock', 'h2'),
    H3: () => exec('formatBlock', 'h3'),
    引用块: () => exec('formatBlock', 'blockquote'),
    代码: () => {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
        const range = sel.getRangeAt(0);
        const code = document.createElement('code');
        code.style.cssText =
          'background:#f3f4f6;padding:2px 6px;border-radius:4px;font-family:monospace;font-size:0.9em';
        range.surroundContents(code);
        debouncedSaveContent();
      } else {
        exec(
          'insertHTML',
          '<code style="background:#f3f4f6;padding:2px 6px;border-radius:4px;font-family:monospace;font-size:0.9em">代码</code>',
        );
      }
    },
    有序列表: () => exec('insertOrderedList'),
    无序列表: () => exec('insertUnorderedList'),
    任务清单: () => {
      const sel = window.getSelection();
      const text = sel && !sel.isCollapsed ? sel.toString() : '';
      exec(
        'insertHTML',
        `<div class="task-checklist-item" style="display:flex;align-items:center;gap:8px;margin:4px 0"><input type="checkbox" style="width:16px;height:16px;accent-color:#5B5FEF;flex-shrink:0" onclick="event.stopPropagation()"><span style="flex:1;outline:none" contenteditable="true">${text || '\u200B'}</span></div>`,
      );
    },
    表格: () => {
      exec(
        'insertHTML',
        '<table style="width:100%;border-collapse:collapse;margin:8px 0"><tr><td style="border:1px solid #e5e7eb;padding:8px">列1</td><td style="border:1px solid #e5e7eb;padding:8px">列2</td><td style="border:1px solid #e5e7eb;padding:8px">列3</td></tr><tr><td style="border:1px solid #e5e7eb;padding:8px">&nbsp;</td><td style="border:1px solid #e5e7eb;padding:8px">&nbsp;</td><td style="border:1px solid #e5e7eb;padding:8px">&nbsp;</td></tr></table>',
      );
    },
    链接: () => {
      const url = prompt('输入链接地址:', 'https://');
      if (url) exec('createLink', url);
    },
    图片: () => {
      const url = prompt('输入图片地址:', 'https://');
      if (url) exec('insertImage', url);
    },
    高亮: () => exec('hiliteColor', '#FEF08A'),
    清除格式: () => {
      // 如果在任务清单内，先解包为普通 p 标签
      const sel = window.getSelection();
      if (sel && sel.anchorNode) {
        let node: Node | null = sel.anchorNode;
        while (node && node !== editorRef.current) {
          if (node instanceof HTMLElement && node.classList?.contains('task-checklist-item')) {
            const span = node.querySelector('span');
            const textHTML = span ? span.innerHTML : '';
            const p = document.createElement('p');
            p.innerHTML = textHTML || '<br>';
            node.parentNode!.replaceChild(p, node);
            const r = document.createRange();
            r.selectNodeContents(p);
            r.collapse(false); // Move to end
            sel.removeAllRanges();
            sel.addRange(r);
            debouncedSaveContent();
            return; // 已经处理完毕
          }
          node = node.parentNode;
        }
      }
      exec('removeFormat');
      exec('formatBlock', 'p');
    },
  };

  const formatTools = [
    [
      { icon: Bold, label: '加粗' },
      { icon: Italic, label: '斜体' },
      { icon: Underline, label: '下划线' },
      { icon: Strikethrough, label: '删除线' },
    ],
    [
      { icon: Heading1, label: 'H1' },
      { icon: Heading2, label: 'H2' },
      { icon: Heading3, label: 'H3' },
      { icon: Quote, label: '引用块' },
      { icon: Code, label: '代码' },
    ],
    [
      { icon: ListOrdered, label: '有序列表' },
      { icon: List, label: '无序列表' },
      { icon: CheckSquare, label: '任务清单' },
      { icon: Table, label: '表格' },
    ],
    [
      { icon: Link, label: '链接' },
      { icon: Image, label: '图片' },
      { icon: Highlighter, label: '高亮' },
      { icon: Eraser, label: '清除格式' },
    ],
  ];

  const handleAddSubtask = () => {
    if (newSubtaskTitle.trim()) {
      addSubtask(taskId, newSubtaskTitle.trim());
      showToast(`已添加子任务`, 'success');
      setNewSubtaskTitle('');
    }
  };

  const handlePriority = (p: Priority) => {
    updateTask(taskId, { priority: p });
    showToast(`优先级已设为「${PRIORITY_OPTIONS.find((o) => o.value === p)?.label}」`, 'success');
    setShowPriorityPicker(false);
  };

  const handleDateChange = (date: string) => {
    updateTask(taskId, { date });
    showToast('日期已更新', 'success');
    setShowDatePicker(false);
  };

  const handleGroupChange = (groupId: string) => {
    updateTask(taskId, { group: groupId, groupId: groupId || null });
    showToast(`已移至「${groups.find((g) => g.id === groupId)?.label || '无分组'}」`, 'success');
    setShowGroupPicker(false);
  };

  const handleRepeatChange = (r: RepeatRule) => {
    updateTask(taskId, { repeat: r });
    showToast(`重复规则：${REPEAT_OPTIONS.find((o) => o.value === r)?.label}`, 'success');
    setShowRepeatPicker(false);
  };

  const handleReminderSave = async () => {
    updateTask(taskId, { reminder: reminderValue, reminderFired: false });
    addNotification(`为「${task?.title}」设置了提醒`, 'info');
    showToast(reminderValue ? '提醒已设置' : '已取消提醒', 'success');
    setShowReminderPicker(false);
    if (mobile && reminderValue && 'Notification' in window && Notification.permission === 'default') {
      try { await Notification.requestPermission(); }
      catch { /* In-app reminders remain available when system notifications are unavailable. */ }
    }
  };

  const handleAddTag = () => {
    if (task && newTag.trim() && !task.tags.includes(newTag.trim())) {
      updateTask(taskId, { tags: [...task.tags, newTag.trim()] });
      showToast(`已添加标签 #${newTag.trim()}`, 'success');
      setNewTag('');
    }
  };

  const handleRemoveTag = (tag: string) => {
    if (task) updateTask(taskId, { tags: task.tags.filter((t) => t !== tag) });
  };

  const handlePin = () => {
    togglePin(taskId);
    showToast(task?.pinned ? '已取消置顶' : '已置顶任务', 'success');
  };

  // 点击编辑器区域空白处时，自动在末尾添加新行并定位光标
  const handleEditorWrapClick = (e: React.MouseEvent) => {
    if (e.target === editorWrapRef.current && editorRef.current) {
      const editor = editorRef.current;

      // 检查编辑器是否完全没内容
      if (!editor.textContent || editor.textContent.trim() === '') {
        editor.focus();
        return;
      }

      const last = editor.lastElementChild;
      let targetNode = last;

      // 如果最后一行本来就是空行，就直接定位到那里，不再追加
      const isEmptyLine = last && (last.innerHTML === '<br>' || last.textContent?.trim() === '');
      if (!isEmptyLine) {
        const newLine = document.createElement('div');
        newLine.innerHTML = '<br>';
        editor.appendChild(newLine);
        targetNode = newLine;
        debouncedSaveContent();
      }

      const sel = window.getSelection();
      if (sel && targetNode) {
        const range = document.createRange();
        range.selectNodeContents(targetNode);
        range.collapse(false); // 光标放到末尾
        sel.removeAllRanges();
        sel.addRange(range);
      } else {
        editor.focus();
      }
    }
  };

  if (!task) {
    return (
      <div className="flex-1 h-full bg-surface flex flex-col items-center justify-center text-gray-400">
        <CheckSquare className="w-16 h-16 mb-4 opacity-20" />
        <p className="text-sm font-medium">选择一个任务查看详情</p>
      </div>
    );
  }

  const currentPriority = PRIORITY_OPTIONS.find((o) => o.value === task.priority) || PRIORITY_OPTIONS[3];
  const currentGroup = groups.find((g) => g.id === task.groupId);
  const currentRepeat = REPEAT_OPTIONS.find((o) => o.value === (task.repeat || 'none')) || REPEAT_OPTIONS[0];

  const dateLabel = (date: string) => {
    if (!date) return '设置日期';
    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    const tomorrowStr = new Date(now.getTime() + 86400000).toISOString().slice(0, 10);
    if (date === todayStr) return '今天';
    if (date === tomorrowStr) return '明天';
    return date;
  };

  const editorContent = (
    <>
      {/* Toolbar */}
      <div className="flex items-center justify-between px-4 lg:px-6 border-b border-gray-100 flex-shrink-0 h-12 relative z-20">
        <div className="flex items-center gap-1 flex-shrink min-w-0 overflow-visible">
          <button
            hidden={!!draftStore}
            onClick={handlePin}
            className={`px-2 py-1 text-xs font-semibold rounded-md transition-colors active:scale-95 flex-shrink-0 ${
              task.pinned ? 'text-warning bg-warning/10' : 'text-gray-400 hover:text-gray-600 hover:bg-gray-100'
            }`}
            title={task.pinned ? '取消置顶' : '置顶'}
          >
            置顶
          </button>
          <div className="h-4 w-px bg-gray-200 mx-0.5 flex-shrink-0" />

          {/* Date */}
          <div className="relative flex-shrink-0">
            <button
              onClick={() => {
                closeAllPickers();
                setShowDatePicker((p) => !p);
              }}
              className="flex items-center gap-1 px-2 py-1 text-sm text-gray-600 hover:bg-gray-100 rounded-md transition-colors active:scale-95"
            >
              <Calendar className="w-4 h-4 text-warning" /> {dateLabel(task.date)}
            </button>
            {showDatePicker && (
              <div className="absolute top-full left-0 mt-1 z-30">
                <DatePicker value={task.date} onChange={handleDateChange} onClose={() => setShowDatePicker(false)} />
              </div>
            )}
          </div>

          {/* Priority */}
          <div className="relative flex-shrink-0">
            <button
              onClick={() => {
                closeAllPickers();
                setShowPriorityPicker((p) => !p);
              }}
              className="flex items-center gap-1 px-2 py-1 text-sm text-gray-600 hover:bg-gray-100 rounded-md transition-colors active:scale-95"
            >
              <Flag className={`w-4 h-4 ${currentPriority.color}`} /> {currentPriority.label}
            </button>
            {showPriorityPicker && (
              <div
                className="absolute top-full left-0 mt-1 bg-surface border border-gray-100 rounded-xl shadow-2xl py-1.5 z-30 min-w-[130px] overflow-hidden"
                onClick={(e) => e.stopPropagation()}
              >
                {PRIORITY_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    onClick={() => handlePriority(opt.value)}
                    className={`w-full flex items-center gap-2.5 px-4 py-2 text-sm hover:bg-gray-50 transition-colors ${task.priority === opt.value ? 'bg-primary/5 font-medium' : ''}`}
                  >
                    <div
                      className={`w-2.5 h-2.5 rounded-full ${opt.value === 'high' ? 'bg-red-500' : opt.value === 'medium' ? 'bg-amber-500' : opt.value === 'low' ? 'bg-blue-500' : 'bg-gray-300'}`}
                    />
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Group */}
          <div className="relative flex-shrink-0">
            <button
              onClick={() => {
                closeAllPickers();
                setShowGroupPicker((p) => !p);
              }}
              className="flex items-center gap-1 px-2 py-1 text-sm text-gray-600 hover:bg-gray-100 rounded-md transition-colors active:scale-95"
            >
              <Folder className="w-4 h-4 text-primary" /> {currentGroup?.label || '无分组'}
            </button>
            {showGroupPicker && (
              <div className="absolute top-full left-0 mt-1 bg-surface border border-gray-200 rounded-lg shadow-lg py-1 z-30 min-w-[120px]">
                <button
                  onClick={() => handleGroupChange('')}
                  className={`w-full flex items-center gap-2 px-3 py-1.5 text-sm hover:bg-gray-50 ${!task.groupId ? 'bg-primary/5' : ''}`}
                >
                  无分组
                </button>
                {groups.map((g) => (
                  <button
                    key={g.id}
                    onClick={() => handleGroupChange(g.id)}
                    className={`w-full flex items-center gap-2 px-3 py-1.5 text-sm hover:bg-gray-50 ${task.groupId === g.id ? 'bg-primary/5' : ''}`}
                  >
                    <div className={`w-2 h-2 rounded-full bg-current ${g.color}`} /> {g.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-shrink-0 ml-2">
          <button
            hidden={!!draftStore}
            onClick={() => setIsFullscreen(!isFullscreen)}
            className="p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-md transition-colors active:scale-95"
            title={isFullscreen ? '退出全屏' : '全屏编辑'}
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
          <button hidden={!!draftStore}
            onClick={() => {
              toggleComplete(taskId);
              showToast(task.completed ? '已取消完成' : '任务已完成', 'success');
            }}
            className={`flex items-center gap-1 px-2.5 py-1.5 text-sm font-medium rounded-lg transition-colors active:scale-95 ${
              task.completed
                ? 'text-gray-500 bg-gray-100 hover:bg-gray-200'
                : 'text-success bg-success/10 hover:bg-success/20'
            }`}
          >
            <CheckCircle2 className="w-4 h-4" /> {task.completed ? '取消' : '完成'}
          </button>
          <button
            onClick={() => {
              if (isFullscreen) setIsFullscreen(false);
              onClose();
            }}
            className="p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-md transition-colors active:scale-95"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Content area */}
      <div className="flex-1 overflow-y-auto flex flex-col" onClick={closeAllPickers}>
        <div className="px-6 lg:px-10 py-6 flex-1 flex flex-col">
          <input
            type="text"
            ref={titleInput}
            value={title}
            onChange={(e) => handleTitleChange(e.target.value)}
            className="w-full text-2xl font-bold text-gray-900 border-none outline-none placeholder-gray-300 mb-3 bg-transparent"
            placeholder="任务名称"
          />

          {/* 标签（始终显示已有标签） */}
          <div className="flex items-center flex-wrap gap-2 mb-4 min-h-[24px]">
            {task.tags.map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-primary/10 text-primary text-xs rounded-full font-medium"
              >
                #{tag}
                <button onClick={() => handleRemoveTag(tag)} className="hover:text-error transition-colors">
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
            {showTagInput ? (
              <input
                type="text"
                value={newTag}
                onChange={(e) => setNewTag(e.target.value)}
                placeholder="标签名"
                autoFocus
                className="px-2 py-0.5 text-xs border border-gray-200 rounded-full outline-none focus:ring-1 focus:ring-primary w-20"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    handleAddTag();
                  }
                  if (e.key === 'Escape') setShowTagInput(false);
                }}
                onBlur={() => {
                  if (!newTag.trim()) setShowTagInput(false);
                }}
              />
            ) : (
              <button
                onClick={() => setShowTagInput(true)}
                className="text-xs text-gray-400 hover:text-primary transition-colors"
              >
                + 标签
              </button>
            )}
          </div>

          {/* 格式工具栏 — 吸附 */}
          <div className="sticky top-0 z-10 bg-surface/95 backdrop-blur-sm -mx-6 lg:-mx-10 px-6 lg:px-10 py-2 mb-2 border-b border-gray-100">
            <div className="flex items-center flex-wrap gap-x-3 gap-y-1">
              {formatTools.map((group, i) => (
                <div key={i} className="flex items-center gap-0.5">
                  {group.map((tool, j) => (
                    <button
                      key={j}
                      title={tool.label}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        formatActions[tool.label]?.();
                      }}
                      className="p-1.5 text-gray-500 hover:text-gray-800 hover:bg-gray-100 rounded-md transition-colors active:scale-95"
                    >
                      <tool.icon className="w-4 h-4" />
                    </button>
                  ))}
                  {i < formatTools.length - 1 && <div className="w-px h-4 bg-gray-200 ml-2" />}
                </div>
              ))}
            </div>
          </div>

          {/* 富文本编辑区 — 包装层占据剩余高度并提供底部留白 */}
          <div ref={editorWrapRef} onClick={handleEditorWrapClick} className="flex-1 cursor-text overflow-y-auto pb-40">
            <div
              ref={editorRef}
              contentEditable
              suppressContentEditableWarning
              onInput={debouncedSaveContent}
              onKeyDown={(e) => {
                // Tab 缩进 / Shift+Tab 取消缩进或者是清除清单格式
                if (e.key === 'Tab') {
                  e.preventDefault();
                  if (e.shiftKey) {
                    const sel = window.getSelection();
                    let inChecklist = false;
                    if (sel && sel.anchorNode) {
                      let node: Node | null = sel.anchorNode;
                      while (node && node !== editorRef.current) {
                        if (node instanceof HTMLElement && node.classList?.contains('task-checklist-item')) {
                          inChecklist = true;
                          formatActions['清除格式']();
                          break;
                        }
                        node = node.parentNode;
                      }
                    }
                    if (!inChecklist) {
                      exec('outdent');
                    }
                  } else {
                    exec('indent');
                  }
                }
                // 任务清单：Enter 自动创建下一行
                if (e.key === 'Enter') {
                  const sel = window.getSelection();
                  if (sel && sel.anchorNode) {
                    let node: Node | null = sel.anchorNode;
                    while (node && node !== editorRef.current) {
                      if (node instanceof HTMLElement && node.classList?.contains('task-checklist-item')) {
                        e.preventDefault();
                        const span = node.querySelector('span');
                        const text = span ? span.textContent || '' : '';

                        // 如果当前是空的任务项，按回车则跳出清单，变成普通段落
                        if (text.trim() === '') {
                          const p = document.createElement('div');
                          p.innerHTML = '<br>';
                          node.parentNode!.replaceChild(p, node);
                          const r = document.createRange();
                          r.selectNodeContents(p);
                          r.collapse(true);
                          sel.removeAllRanges();
                          sel.addRange(r);
                          debouncedSaveContent();
                          break;
                        }

                        // 如果非空，创建下一个任务项
                        const newItem = document.createElement('div');
                        newItem.className = 'task-checklist-item';
                        newItem.style.cssText = 'display:flex;align-items:center;gap:8px;margin:4px 0';
                        newItem.innerHTML =
                          '<input type="checkbox" style="width:16px;height:16px;accent-color:#5B5FEF;flex-shrink:0" onclick="event.stopPropagation()"><span style="flex:1;outline:none" contenteditable="true">\u200B</span>';
                        node.parentNode!.insertBefore(newItem, node.nextSibling);
                        const newSpan = newItem.querySelector('span');
                        if (newSpan) {
                          const r = document.createRange();
                          r.selectNodeContents(newSpan);
                          r.collapse(true);
                          sel.removeAllRanges();
                          sel.addRange(r);
                        }
                        debouncedSaveContent();
                        break;
                      }
                      node = node.parentNode;
                    }
                  }
                }
                // Ctrl 快捷键
                if (e.ctrlKey || e.metaKey) {
                  if (e.key === 'b') {
                    e.preventDefault();
                    exec('bold');
                  }
                  if (e.key === 'i') {
                    e.preventDefault();
                    exec('italic');
                  }
                  if (e.key === 'u') {
                    e.preventDefault();
                    exec('underline');
                  }
                  if (e.key === 'k') {
                    e.preventDefault();
                    const url = prompt('输入链接地址:', 'https://');
                    if (url) exec('createLink', url);
                  }
                }
              }}
              onKeyUp={(e) => {
                // Markdown 自动转换 (在空格键抬起时触发)
                if (e.key === ' ') {
                  const sel = window.getSelection();
                  if (!sel || !sel.anchorNode) return;
                  const node = sel.anchorNode;
                  if (node.nodeType === Node.TEXT_NODE) {
                    const text = node.textContent || '';
                    if (/^#\s$/.test(text)) {
                      e.preventDefault();
                      node.textContent = '';
                      exec('formatBlock', 'h1');
                    } else if (/^##\s$/.test(text)) {
                      e.preventDefault();
                      node.textContent = '';
                      exec('formatBlock', 'h2');
                    } else if (/^###\s$/.test(text)) {
                      e.preventDefault();
                      node.textContent = '';
                      exec('formatBlock', 'h3');
                    } else if (/^[*-]\s$/.test(text)) {
                      e.preventDefault();
                      node.textContent = '';
                      exec('insertUnorderedList');
                    } else if (/^1\.\s$/.test(text)) {
                      e.preventDefault();
                      node.textContent = '';
                      exec('insertOrderedList');
                    } else if (/^>\s$/.test(text)) {
                      e.preventDefault();
                      node.textContent = '';
                      exec('formatBlock', 'blockquote');
                    } else if (/^\[\]\s$/.test(text) || /^-\s?\[\]\s$/.test(text) || /^-\s?\[ \]\s$/.test(text)) {
                      e.preventDefault();
                      node.textContent = '';
                      formatActions['任务清单']();
                    }
                  }
                }
              }}
              className="outline-none text-gray-700 leading-relaxed min-h-[2em]
                [&_h1]:text-2xl [&_h1]:font-bold [&_h1]:text-gray-900 [&_h1]:mt-6 [&_h1]:mb-3
                [&_h2]:text-xl [&_h2]:font-bold [&_h2]:text-gray-800 [&_h2]:mt-5 [&_h2]:mb-2
                [&_h3]:text-lg [&_h3]:font-semibold [&_h3]:text-gray-800 [&_h3]:mt-4 [&_h3]:mb-2
                [&_blockquote]:border-l-4 [&_blockquote]:border-primary/40 [&_blockquote]:pl-4 [&_blockquote]:py-1 [&_blockquote]:my-3 [&_blockquote]:text-gray-600 [&_blockquote]:italic
                [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:my-2
                [&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:my-2
                [&_li]:my-1
                [&_a]:text-primary [&_a]:underline
                [&_table]:w-full [&_table]:my-3
                [&_td]:border [&_td]:border-gray-200 [&_td]:p-2
                [&_img]:max-w-full [&_img]:rounded-lg [&_img]:my-3
                empty:before:content-['添加描述...'] empty:before:text-gray-300"
            />
          </div>

          {/* 子任务 */}
          <div className="space-y-3 mt-8 pt-6 border-t border-gray-100">
            <div className="text-xs font-semibold text-gray-400 uppercase tracking-wider px-1">
              子任务 ({task.subtasks?.filter((s) => s.completed).length || 0}/{task.subtasks?.length || 0})
            </div>
            {task.subtasks?.map((sub) => (
              <div
                key={sub.id}
                className="flex items-center gap-3 group cursor-pointer"
                onClick={() => toggleSubtask(taskId, sub.id)}
              >
                <div
                  className={`flex-shrink-0 w-4 h-4 rounded border flex items-center justify-center transition-colors ${
                    sub.completed ? 'border-success bg-success/10' : 'border-gray-300 hover:border-primary'
                  }`}
                >
                  {sub.completed && <Check className="w-3 h-3 text-success" />}
                </div>
                <span className={`flex-1 text-sm ${sub.completed ? 'text-gray-400 line-through' : 'text-gray-700'}`}>
                  {sub.title}
                </span>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    deleteSubtask(taskId, sub.id);
                    showToast('已删除子任务', 'info');
                  }}
                  className="opacity-0 group-hover:opacity-100 p-1 text-gray-400 hover:text-error transition-opacity active:scale-95"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleAddSubtask();
              }}
              className="flex items-center gap-3 text-sm text-gray-600 group"
            >
              <button
                type="submit"
                className="flex-shrink-0 w-4 h-4 flex items-center justify-center text-gray-400 group-hover:text-primary transition-colors"
              >
                <Plus className="w-4 h-4" />
              </button>
              <input
                type="text"
                value={newSubtaskTitle}
                onChange={(e) => setNewSubtaskTitle(e.target.value)}
                placeholder="添加子任务，回车保存"
                className="flex-1 border-none outline-none bg-transparent placeholder-gray-400"
              />
            </form>

            {/* 底部操作栏 */}
            <div className="flex items-center gap-3 pt-4 border-t border-gray-100 flex-wrap">
              {/* 提醒 */}
              <div className="relative">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    closeAllPickers();
                    setShowReminderPicker((p) => !p);
                  }}
                  className={`flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-lg transition-colors active:scale-95 ${
                    task.reminder ? 'text-primary bg-primary/10' : 'text-gray-600 hover:bg-gray-100'
                  }`}
                >
                  <Bell className="w-4 h-4" /> {task.reminder ? '已设提醒' : '设置提醒'}
                </button>
                {showReminderPicker && (
                  <div
                    className="absolute bottom-full left-0 mb-1 bg-surface border border-gray-200 rounded-lg shadow-lg p-3 z-30 min-w-[220px]"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <label className="block text-xs text-gray-500 mb-1.5">提醒时间</label>
                    <input
                      type="datetime-local"
                      value={reminderValue}
                      onChange={(e) => setReminderValue(e.target.value)}
                      className="w-full px-2 py-1.5 text-sm border border-gray-200 rounded-md focus:outline-none focus:ring-1 focus:ring-primary mb-2"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={handleReminderSave}
                        className="flex-1 px-2 py-1.5 text-xs bg-primary text-white rounded-md hover:bg-primary/90 font-medium"
                      >
                        保存
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setReminderValue('');
                          updateTask(taskId, { reminder: '' });
                          setShowReminderPicker(false);
                          showToast('已取消提醒', 'info');
                        }}
                        className="px-2 py-1.5 text-xs text-gray-500 hover:bg-gray-100 rounded-md"
                      >
                        清除
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* 重复 */}
              <div className="relative">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    closeAllPickers();
                    setShowRepeatPicker((p) => !p);
                  }}
                  className={`flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-lg transition-colors active:scale-95 ${
                    task.repeat && task.repeat !== 'none'
                      ? 'text-primary bg-primary/10'
                      : 'text-gray-600 hover:bg-gray-100'
                  }`}
                >
                  <Repeat className="w-4 h-4" /> {currentRepeat.label}
                </button>
                {showRepeatPicker && (
                  <div
                    className="absolute bottom-full left-0 mb-1 bg-surface border border-gray-200 rounded-lg shadow-lg py-1 z-30 min-w-[100px]"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {REPEAT_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        onClick={() => handleRepeatChange(opt.value)}
                        className={`w-full flex items-center px-3 py-1.5 text-sm hover:bg-gray-50 ${(task.repeat || 'none') === opt.value ? 'bg-primary/5 text-primary' : 'text-gray-700'}`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* 标签 */}
              <button
                onClick={() => {
                  setShowTagInput(true);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-lg transition-colors active:scale-95 ${
                  task.tags.length > 0 ? 'text-primary bg-primary/10' : 'text-gray-600 hover:bg-gray-100'
                }`}
              >
                <Tag className="w-4 h-4" /> {task.tags.length > 0 ? `${task.tags.length} 个标签` : '标签'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  );

  /* ─── 全屏 ─── */
  if (isFullscreen) {
    return (
      <AnimatePresence>
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 bg-surface flex flex-col"
        >
          {editorContent}
        </motion.div>
      </AnimatePresence>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.2, ease: 'easeOut' }}
      className="flex-1 h-full bg-surface flex flex-col overflow-hidden"
    >
      {editorContent}
    </motion.div>
  );
}
