import React, { useState, useMemo } from 'react';
import { useToast } from '../contexts/ToastContext';
import { useTaskStore } from '../store/TaskStore';
import { Inbox, Sun, CheckCircle2, Trash2, Plus, ChevronLeft, Folder, Pencil, Tag } from 'lucide-react';

interface CategoryPanelProps {
  isVisible: boolean;
  setIsVisible: (val: boolean) => void;
  width: number;
  activeCategory: string;
  setActiveCategory: (val: string) => void;
}

export default function CategoryPanel({
  isVisible,
  setIsVisible,
  width,
  activeCategory,
  setActiveCategory,
}: CategoryPanelProps) {
  const { showToast } = useToast();
  const { tasks, groups, addGroup, renameGroup, updateGroupColor, deleteGroup } = useTaskStore();
  const [isAddingGroup, setIsAddingGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [colorPickerId, setColorPickerId] = useState<string | null>(null);
  // The task store already contains every page, including trash. Avoid a second /tags request on each edit.
  const userTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const task of tasks) {
      if (task.deleted) continue;
      for (const tag of task.tags || []) {
        const name = typeof tag === 'string' && tag.trim();
        if (name) counts.set(name, (counts.get(name) || 0) + 1);
      }
    }
    return Array.from(counts, ([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
  }, [tasks]);

  const GROUP_COLORS = [
    'text-primary',
    'text-accent',
    'text-red-500',
    'text-amber-500',
    'text-green-500',
    'text-pink-500',
    'text-cyan-500',
  ];

  const todayStr = new Date().toISOString().slice(0, 10);
  const allCount = tasks.filter((t) => !t.completed && !t.deleted).length;
  const todayCount = tasks.filter((t) => !t.completed && !t.deleted && t.date === todayStr).length;
  const doneCount = tasks.filter((t) => t.completed && !t.deleted).length;
  const trashCount = tasks.filter((t) => t.deleted).length;

  const systemViews = [
    { id: 'all', icon: Inbox, label: '全部任务', count: allCount },
    { id: 'today', icon: Sun, label: '今日待办', count: todayCount, color: 'text-warning' },
    { id: 'done', icon: CheckCircle2, label: '已完成', count: doneCount, color: 'text-success' },
    { id: 'trash', icon: Trash2, label: '垃圾桶', count: trashCount, color: 'text-gray-400' },
  ];

  const groupCounts = groups.map((g) => ({
    ...g,
    count: tasks.filter((t) => !t.completed && !t.deleted && t.groupId === g.id).length,
  }));

  const handleAddGroup = () => {
    if (newGroupName.trim()) {
      addGroup(newGroupName.trim());
      showToast(`已创建清单「${newGroupName.trim()}」`, 'success');
      setNewGroupName('');
      setIsAddingGroup(false);
    }
  };

  const handleRenameGroup = (id: string) => {
    if (renameValue.trim() && renameValue.trim() !== groups.find((g) => g.id === id)?.label) {
      renameGroup(id, renameValue.trim());
      showToast(`清单已重命名为「${renameValue.trim()}」`, 'success');
    }
    setRenamingId(null);
  };

  const startRename = (id: string, currentLabel: string) => {
    setRenamingId(id);
    setRenameValue(currentLabel);
  };

  const handleDeleteGroup = (e: React.MouseEvent, id: string, label: string) => {
    e.stopPropagation();
    deleteGroup(id);
    if (activeCategory === id) setActiveCategory('all');
    showToast(`已删除清单「${label}」`, 'info');
  };

  /* ─── 收起态 ─── */
  if (!isVisible) {
    return (
      <div className="h-full w-16 bg-surface-alt border-r border-gray-200 flex flex-col items-center py-4 gap-1 flex-shrink-0">
        <button
          onClick={() => setIsVisible(true)}
          className="p-2.5 text-gray-400 hover:text-primary hover:bg-primary/10 rounded-xl transition-all duration-200 active:scale-95 mb-2"
          title="展开清单面板"
        >
          <Folder className="w-5 h-5" />
        </button>
        {systemViews.map((v) => (
          <button
            key={v.id}
            onClick={() => {
              setActiveCategory(v.id);
              setIsVisible(true);
            }}
            className={`p-2.5 rounded-xl transition-all duration-200 active:scale-95 ${activeCategory === v.id ? 'text-primary bg-primary/10' : 'text-gray-400 hover:text-gray-600 hover:bg-gray-100'}`}
            title={v.label}
          >
            <v.icon className="w-5 h-5" />
          </button>
        ))}
      </div>
    );
  }

  /* ─── 展开态 ─── */
  return (
    <div
      style={{ width }}
      className="h-full bg-surface-alt border-r border-gray-200 flex flex-col flex-shrink-0 overflow-hidden"
    >
      <div className="h-14 flex items-center justify-between px-4 border-b border-gray-100 flex-shrink-0">
        <span className="font-semibold text-gray-700">清单</span>
        <button
          onClick={() => setIsVisible(false)}
          className="p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-md transition-colors active:scale-95"
          title="收起"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto py-4 px-3 space-y-6" style={{ scrollbarWidth: 'none' }}>
        {/* 系统视图 */}
        <div>
          <div className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2 px-2">视图</div>
          <div className="space-y-1">
            {systemViews.map((view) => (
              <button
                key={view.id}
                onClick={() => setActiveCategory(view.id)}
                className={`w-full flex items-center justify-between px-2 py-2 rounded-lg transition-colors active:scale-95 ${
                  activeCategory === view.id ? 'bg-primary/10 text-primary' : 'text-gray-700 hover:bg-gray-100'
                }`}
              >
                <div className="flex items-center gap-3">
                  <view.icon
                    className={`w-4 h-4 ${activeCategory === view.id ? 'text-primary' : view.color || 'text-gray-500'}`}
                  />
                  <span className="text-sm font-medium">{view.label}</span>
                </div>
                {view.count > 0 && (
                  <span
                    className={`text-xs font-medium px-1.5 py-0.5 rounded-full ${
                      activeCategory === view.id ? 'bg-primary/20 text-primary' : 'bg-gray-100 text-gray-500'
                    }`}
                  >
                    {view.count}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>

        {/* 我的清单 */}
        <div>
          <div className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2 px-2 flex items-center justify-between">
            <span>我的清单</span>
            <button
              onClick={() => setIsAddingGroup(true)}
              className="p-1 hover:bg-gray-200 rounded text-gray-500 transition-colors active:scale-95"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>

          {isAddingGroup && (
            <div className="px-2 mb-2">
              <input
                type="text"
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                placeholder="清单名称"
                autoFocus
                className="w-full px-2 py-1.5 text-sm border border-gray-200 rounded-md focus:outline-none focus:ring-1 focus:ring-primary"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleAddGroup();
                  if (e.key === 'Escape') {
                    setIsAddingGroup(false);
                    setNewGroupName('');
                  }
                }}
                onBlur={() => {
                  if (newGroupName.trim()) handleAddGroup();
                  else {
                    setIsAddingGroup(false);
                    setNewGroupName('');
                  }
                }}
              />
            </div>
          )}

          <div className="space-y-1">
            {groupCounts.map((list) => (
              <div key={list.id}>
                {renamingId === list.id ? (
                  /* 重命名模式 — onBlur 自动保存 */
                  <div className="flex items-center gap-2 px-2 py-1.5">
                    <div className={`w-2 h-2 rounded-full bg-current ${list.color} flex-shrink-0`} />
                    <input
                      type="text"
                      value={renameValue}
                      onChange={(e) => setRenameValue(e.target.value)}
                      autoFocus
                      className="flex-1 px-2 py-0.5 text-sm border border-gray-200 rounded-md focus:outline-none focus:ring-1 focus:ring-primary"
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === 'Escape') (e.target as HTMLInputElement).blur();
                      }}
                      onBlur={() => handleRenameGroup(list.id)}
                    />
                  </div>
                ) : (
                  /* 正常模式 */
                  <button
                    onClick={() => setActiveCategory(list.id)}
                    className={`w-full flex items-center justify-between px-2 py-2 rounded-lg transition-colors group active:scale-95 ${
                      activeCategory === list.id ? 'bg-primary/10 text-primary' : 'text-gray-700 hover:bg-gray-100'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className="relative">
                        <div
                          className={`w-2.5 h-2.5 rounded-full cursor-pointer hover:scale-125 transition-transform bg-current ${list.color}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setColorPickerId(colorPickerId === list.id ? null : list.id);
                          }}
                          title="更换颜色"
                        />
                        {colorPickerId === list.id && (
                          <div
                            className="absolute top-full left-0 mt-1 bg-surface rounded-lg shadow-xl border border-gray-100 p-2 flex gap-1.5 z-30"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {GROUP_COLORS.map((c) => (
                              <button
                                key={c}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  updateGroupColor(list.id, c);
                                  setColorPickerId(null);
                                }}
                                className={`w-5 h-5 rounded-full bg-current ${c} hover:scale-110 transition-transform ${list.color === c ? 'ring-2 ring-offset-1 ring-gray-400' : ''}`}
                              />
                            ))}
                          </div>
                        )}
                      </div>
                      <span className="text-sm font-medium">{list.label}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          startRename(list.id, list.label);
                        }}
                        className="opacity-0 group-hover:opacity-100 p-1 text-gray-400 hover:text-primary transition-opacity"
                        title="重命名"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                      <button
                        onClick={(e) => handleDeleteGroup(e, list.id, list.label)}
                        className="opacity-0 group-hover:opacity-100 p-1 text-gray-400 hover:text-error transition-opacity"
                        title="删除"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                      <span
                        className={`text-xs font-medium px-1.5 py-0.5 rounded-full ${
                          activeCategory === list.id ? 'bg-primary/20 text-primary' : 'bg-gray-100 text-gray-500'
                        }`}
                      >
                        {list.count}
                      </span>
                    </div>
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* 标签 */}
        {userTags.length > 0 && (
          <div>
            <div className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2 px-2">标签</div>
            <div className="space-y-1">
              {userTags.map((tag) => (
                <button
                  key={tag.name}
                  onClick={() => setActiveCategory(`tag:${tag.name}`)}
                  className={`w-full flex items-center justify-between px-2 py-2 rounded-lg transition-colors active:scale-95 ${
                    activeCategory === `tag:${tag.name}`
                      ? 'bg-primary/10 text-primary'
                      : 'text-gray-700 hover:bg-gray-100'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <Tag
                      className={`w-4 h-4 ${activeCategory === `tag:${tag.name}` ? 'text-primary' : 'text-gray-400'}`}
                    />
                    <span className="text-sm font-medium truncate">{tag.name}</span>
                  </div>
                  <span
                    className={`text-xs font-medium px-1.5 py-0.5 rounded-full ${
                      activeCategory === `tag:${tag.name}` ? 'bg-primary/20 text-primary' : 'bg-gray-100 text-gray-500'
                    }`}
                  >
                    {tag.count}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="p-3 border-t border-gray-100 flex-shrink-0">
        <button
          onClick={() => setIsAddingGroup(true)}
          className="w-full flex items-center justify-center gap-2 py-2 text-sm font-medium text-gray-500 hover:text-gray-800 hover:bg-gray-100 rounded-lg transition-colors active:scale-95"
        >
          <Plus className="w-4 h-4" /> 新建清单
        </button>
      </div>
    </div>
  );
}
