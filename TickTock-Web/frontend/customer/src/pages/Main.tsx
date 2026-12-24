import { Feedback } from '../components/Feedback';
import { WorkspaceSettings } from '../mobile/MobileSettings';
import { useState, useCallback } from 'react';
import NavRail from '../components/NavRail';
import CategoryPanel from '../components/CategoryPanel';
import ListPanel from '../components/ListPanel';
import EditorPane from '../components/EditorPane';
import ResizeHandle from '../components/ResizeHandle';
import { useWorkspace } from '../mobile/workspace';
import MobileHabits from '../mobile/pages/MobileHabits';
import { Link } from 'react-router-dom';
import MobileAppShell from '../mobile/MobileAppShell';
import CalendarView from './CalendarView';
import FocusTimer from './FocusTimer';
import PriorityMatrix from './PriorityMatrix';
import CountdownTimer from './CountdownTimer';
import Settings from './Settings';
import Statistics from './Statistics';
import { useTaskStore } from '../store/TaskStore';
import { useIsMobile } from '../hooks/useIsMobile';

export default function Main() {
  const { tasks, groups } = useTaskStore();
  const isMobile = useIsMobile();
  const { profileId } = useWorkspace();

  const [isNavExpanded, setIsNavExpanded] = useState(false);
  const [isCategoryVisible, setIsCategoryVisible] = useState(true);
  const [isListVisible, setIsListVisible] = useState(Boolean(profileId));

  const [activeModule, setActiveModule] = useState('taskhub');
  const [activeCategory, setActiveCategory] = useState(profileId ? 'all' : '');
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);

  // 可调面板宽度
  const [categoryWidth, setCategoryWidth] = useState(220);
  const [listWidth, setListWidth] = useState(300);

  const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

  const onCategoryResize = useCallback((delta: number) => {
    setCategoryWidth((w) => clamp(w + delta, 160, 350));
  }, []);

  const onListResize = useCallback((delta: number) => {
    setListWidth((w) => clamp(w + delta, 220, 500));
  }, []);

  const handleCategorySelect = (cat: string) => {
    setActiveCategory(cat);
    setIsListVisible(true);
    setSelectedTaskId(null);
  };

  /** 从搜索结果跳转到具体任务 */
  const handleNavigateToTask = useCallback(
    (taskId: string) => {
      const task = tasks.find((t) => t.id === taskId);
      if (!task) return;

      // 切换到任务中心模块
      setActiveModule('taskhub');
      setIsListVisible(true);

      // 定位到任务所在分类
      const validGroup = groups.find((g) => g.id === task.groupId);
      setActiveCategory(validGroup ? task.groupId! : 'all');

      // 打开任务详情
      setSelectedTaskId(taskId);
    },
    [tasks, groups],
  );

  const renderMainContent = () => {
    switch (activeModule) {
      case 'timeline':
        return <CalendarView onNavigateToTask={handleNavigateToTask} />;
      case 'focuslab':
        return <FocusTimer onNavigateToTask={handleNavigateToTask} />;
      case 'prioritygrid':
        return <PriorityMatrix />;
      case 'countdown':
        return <CountdownTimer />;
      case 'settings':
        return profileId ? <section className="h-full overflow-y-auto p-8"><h1 className="text-xl font-semibold mb-4">本地设置</h1>
          <Link className="text-primary" to="/local-users">管理本地档案与启动方式</Link>
          <WorkspaceSettings dataOnly />
          <Feedback /></section> : <Settings />;
      case 'habits':
        return <section className="pc-habits"><h1>习惯打卡</h1><MobileHabits /></section>;
      case 'statistics':
        return <Statistics />;
      case 'taskhub':
      default:
        return selectedTaskId ? (
          <EditorPane taskId={selectedTaskId} onClose={() => setSelectedTaskId(null)} />
        ) : (
          <div className="h-full flex flex-col items-center justify-center text-gray-400 bg-surface">
            <div className="bg-gray-50 p-6 rounded-full mb-6">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="48"
                height="48"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="opacity-50"
              >
                <path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z" />
                <polyline points="14 2 14 8 20 8" />
                <line x1="16" x2="8" y1="13" y2="13" />
                <line x1="16" x2="8" y1="17" y2="17" />
                <line x1="10" x2="8" y1="9" y2="9" />
              </svg>
            </div>
            <p className="text-lg font-medium text-gray-600 mb-2">欢迎来到 TickTock</p>
            <p className="text-sm">在左侧选择一个分类，然后点击任务开始编辑</p>
          </div>
        );
    }
  };

  const isTaskHub = activeModule === 'taskhub';

  if (isMobile) {
    return <MobileAppShell />;
  }

  return (
    <div className="h-screen w-full flex overflow-hidden bg-app-bg font-sans">
      <NavRail
        isExpanded={isNavExpanded}
        setIsExpanded={setIsNavExpanded}
        activeModule={activeModule}
        setActiveModule={(mod) => {
          setActiveModule(mod);
          setSelectedTaskId(null);
          setIsListVisible(false);
          setActiveCategory('');
        }}
        onNavigateToTask={handleNavigateToTask}
      />

      {isTaskHub && (
        <>
          <CategoryPanel
            isVisible={isCategoryVisible}
            setIsVisible={setIsCategoryVisible}
            width={categoryWidth}
            activeCategory={activeCategory}
            setActiveCategory={handleCategorySelect}
          />
          {isCategoryVisible && <ResizeHandle onResize={onCategoryResize} />}
        </>
      )}

      {isTaskHub && isListVisible && activeCategory && (
        <>
          <ListPanel
            isVisible={isListVisible}
            setIsVisible={setIsListVisible}
            width={listWidth}
            activeCategory={activeCategory}
            onTaskSelect={(id) => setSelectedTaskId(id)}
            selectedTaskId={selectedTaskId}
          />
          {isListVisible && <ResizeHandle onResize={onListResize} />}
        </>
      )}

      <div className="flex-1 min-w-0 h-full overflow-hidden">{renderMainContent()}</div>
    </div>
  );
}
