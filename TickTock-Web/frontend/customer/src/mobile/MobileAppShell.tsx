import { accountKey } from '../../../endpoints';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { Priority } from '@ticktock/shared-types/customer';
import { RefreshCw } from 'lucide-react';
import { useWorkspace } from './workspace';
import { useAuth } from '../store/AuthStore';
import { useTaskStore } from '../store/TaskStore';
import { prefKey } from './MobileSettings';
import { SettingsDrawer, type DrawerView } from './SettingsDrawer';
import { GlassTabs, tabOrder } from './components/GlassTabs';
import { MobilePageHeader, SettingsAction } from './components/MobilePrimitives';
import { DetailTransition } from './components/DetailTransition';
import MobileTaskEditor from './components/MobileTaskEditor';
import type { MobileTab } from './mobileConfig';
import MobileCountdown, { CountdownAlarms } from './pages/MobileCountdown';
import MobileFocus from './pages/MobileFocus';
import MobileMatrix from './pages/MobileMatrix';
import MobileStats from './pages/MobileStats';
import MobileTasks from './pages/MobileTasks';
import { useOverlayBack } from './useOverlayBack';
import { useSegmentDrag } from './useSegmentDrag';
import './mobile.css';

const screens = ['lists', 'today', 'done', 'trash', 'matrix', 'focus', 'habits', 'events', 'stats'] as const;
type Screen = (typeof screens)[number];
type Detail = { id?: string; priority?: Priority; screen: Screen };
type Resume = { screen?: Screen; tasks?: Screen; countdown?: Screen; offsets?: Partial<Record<Screen, number>> };
function tabFor(screen: Screen): MobileTab {
  if (screen === 'habits' || screen === 'events') return 'countdown';
  if (screen === 'matrix' || screen === 'focus' || screen === 'stats') return screen;
  return 'tasks';
}
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (n: number, limit: number) => Math.max(-limit, Math.min(limit, n));
const slideTiming = (sub: boolean, offset: number): KeyframeAnimationOptions => ({
  duration: sub ? 160 : 120 + 140 * Math.min(1, Math.abs(offset) / innerWidth),
  easing: 'cubic-bezier(.2,.65,.25,1)',
  // Keep the old page offscreen until React commits hidden and the layout effect cleans up.
  fill: 'both',
});

function pageBody(panel: HTMLElement | null, sub: boolean) {
  return sub ? panel?.querySelector(':scope > div > main, :scope > div > .task-pane > main') : panel;
}

// Tasks and timers keep their controls outside the scrolling rows.
function scrollArea(panel: HTMLElement) {
  return panel.querySelector<HTMLElement>('.list-layer:not([inert]) .task-scroller, .task-screen > .task-pane .task-scroller, .timer-scroller') ?? panel;
}

function resumePosition(identity: string): Resume {
  if (performance.getEntriesByType('navigation').at(0)?.toJSON().type !== 'reload') return {};
  try {
    const saved = JSON.parse(sessionStorage.getItem(prefKey(identity, 'position')) || '{}');
    return screens.includes(saved?.screen) ? saved : {};
  } catch { return {}; }
}

export default function MobileAppShell({ initialTab = 'tasks' }: { initialTab?: MobileTab }) {
  const leaveList = useOverlayBack();
  const { profileId } = useWorkspace(), { user } = useAuth();
  const { reloadData } = useTaskStore();
  const identity = profileId || (user?.id ? accountKey(user.id) : '');
  const location = useLocation();
  const navigate = useNavigate();
  const path = location.pathname + location.search + location.hash;
  const settings: DrawerView | undefined = location.state?.mobileDrawer;
  const route = location.state?.mobileIdentity === identity ? location.state : undefined;
  const detail: Detail | undefined = route?.mobileTask;
  const group: string = route?.mobileGroup || '';
  const [resume] = useState(() => resumePosition(identity));
  const [query, setQuery] = useState('');
  const [taskSection, setTaskSection] = useState<Screen>(() => {
    if (group) return 'lists';
    const saved = (localStorage.getItem(prefKey(identity, 'taskStart')) || resume.tasks) as Screen;
    return screens.includes(saved) && tabFor(saved) === 'tasks' ? saved : 'today';
  });
  const [timerSection, setTimerSection] = useState<Screen>(resume.countdown === 'events' ? 'events' : 'habits');
  const [screen, setScreen] = useState<Screen>(() => {
    if (detail) return detail.screen;
    if (group) return 'lists';
    const saved = localStorage.getItem(prefKey(identity, 'start')) as MobileTab;
    const tab = tabOrder.includes(saved) ? saved : resume.screen ? tabFor(resume.screen) : initialTab;
    return tab === 'tasks' ? taskSection : tab === 'countdown' ? timerSection : tab;
  });
  const activeTab = tabFor(screen);
  const [visited, setVisited] = useState<Screen[]>(screen === 'focus' ? [screen] : [screen, 'focus']);
  const [focusRequest, setFocusRequest] = useState<{ taskId: string; nonce: number }>();
  const [taskOrigin, setTaskOrigin] = useState<HTMLElement>();
  function push(state: object) {
    navigate(path, { state: { ...location.state, mobileIdentity: identity, ...state } });
  }
  function openSettings(view: DrawerView = 'menu') { push({ mobileDrawer: view }); }
  const pendingUpload = useRef(!profileId && !!sessionStorage.getItem('ticktock_upload_from'));
  useEffect(() => {
    if (pendingUpload.current && !settings) openSettings('data');
    pendingUpload.current = false;
  }, []);
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme:dark)');
    const apply = () => {
      const theme = localStorage.getItem(prefKey(identity, 'theme')) || 'system';
      document.documentElement.classList.toggle('dark', theme === 'dark' || (theme === 'system' && mq.matches));
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [identity]);

  const shell = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const save = () => {
      const offsets: Resume['offsets'] = {};
      shell.current?.querySelectorAll<HTMLElement>('.mobile-scroll[data-screen]').forEach(el => {
        offsets[el.dataset.screen as Screen] = scrollArea(el).scrollTop;
      });
      sessionStorage.setItem(prefKey(identity, 'position'), JSON.stringify({ screen, tasks: taskSection, countdown: timerSection, offsets }));
    };
    window.addEventListener('pagehide', save);
    return () => window.removeEventListener('pagehide', save);
  }, [identity, screen, taskSection, timerSection]);
  const panel = useRef<HTMLDivElement>(null);
  const pendingOffsets = useRef({ ...resume.offsets });
  useLayoutEffect(() => {
    const el = panel.current && scrollArea(panel.current), top = pendingOffsets.current[screen];
    if (!el || !top || !el.firstElementChild) return;
    // Strict Mode can clean up the first observer before any rows have loaded.
    // Consume a saved offset only after restoration or the loading timeout.
    const finish = () => {
      delete pendingOffsets.current[screen];
      observer.disconnect();
      clearTimeout(timeout);
    };
    const observer = new ResizeObserver(() => {
      el.scrollTop = top;
      if (el.scrollTop >= top - 1) finish();
    });
    const timeout = window.setTimeout(finish, 1800);
    observer.observe(el.firstElementChild);
    return () => { clearTimeout(timeout); observer.disconnect(); };
  }, [screen]);

  const touch = useRef<{ x: number; y: number; sampleX: number; time: number; velocity: number; pull: boolean } | null>(null);
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [departing, setDeparting] = useState<Screen | null>(null);
  const previousPanel = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState(0);
  const cancelTap = useRef(false);
  const segments = useSegmentDrag(cancelTap);
  const dragValue = useRef(0);
  const enterOffset = useRef(0);

  function visit(next: Screen) {
    setVisited(prev => prev.includes(next) ? prev : [...prev, next]);
  }
  function select(next: Screen, distance?: number) {
    if (next === screen) return;
    if (tabFor(next) === 'tasks') setTaskSection(next);
    if (tabFor(next) === 'countdown') setTimerSection(next);
    setDeparting(reducedMotion() ? null : screen);
    // A second tap can reverse a slide before either page reaches its destination.
    const returning = next === departing ? pageBody(previousPanel.current, tabFor(next) === activeTab) : null;
    enterOffset.current = distance ?? returning?.getBoundingClientRect().left
      ?? Math.sign(screens.indexOf(next) - screens.indexOf(screen)) * innerWidth;
    visit(next);
    setScreen(next);
  }
  function switchTab(tab: MobileTab) {
    if (tab !== activeTab) navigator.vibrate?.(8);
    select(tab === 'tasks' ? taskSection : tab === 'countdown' ? timerSection : tab);
  }
  function openTask(id?: string, origin?: HTMLElement, priority?: Priority) {
    setTaskOrigin(origin);
    push({ mobileTask: { id, priority, screen } });
  }
  function focusTask(taskId: string) {
    if (detail) navigate(-1);
    setFocusRequest(request => ({ taskId, nonce: (request?.nonce || 0) + 1 }));
    select('focus');
  }
  function filter(id: string) {
    if (!screens.includes(id as Screen)) {
      push({ mobileGroup: id });
      select('lists');
      return;
    }
    if (group) leaveList(navigate);
    select(id as Screen);
  }
  useEffect(() => {
    if (!detail) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) navigate(-1);
    };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [detail, navigate]);
  useLayoutEffect(() => {
    if (!departing) return;
    const offset = enterOffset.current;
    const width = Math.sign(screens.indexOf(screen) - screens.indexOf(departing)) * innerWidth;
    const sub = tabFor(departing) === activeTab;
    const timing = slideTiming(sub, offset);
    const slide = (element: HTMLElement | null, from: number, to: number) =>
      pageBody(element, sub)?.animate([{ transform: 'translateX(' + from + 'px)' }, { transform: 'translateX(' + to + 'px)' }], timing);
    const incoming = slide(panel.current, offset, 0);
    const outgoing = slide(previousPanel.current, offset - width, -width);
    const titles = shell.current?.querySelectorAll('.mobile-titles h1');
    const fraction = Math.min(1, Math.abs(offset / innerWidth));
    const animateTitle = (el: Element | undefined, from: number, to: number) => el?.animate(
      [from, to].map(x => ({ opacity: 1 - Math.abs(x), transform: 'translateX(' + x * Math.sign(width) * 25 + 'px)' })), timing);
    const titleIn = !sub && animateTitle(titles?.[0], fraction, 0);
    const titleOut = !sub && animateTitle(titles?.[1], fraction - 1, -1);
    const transition = incoming ?? outgoing;
    const finish = () => setDeparting(null);
    const fallback = transition ? undefined : requestAnimationFrame(finish);
    if (transition) transition.onfinish = finish;
    return () => {
      if (fallback !== undefined) cancelAnimationFrame(fallback);
      if (transition) transition.onfinish = null;
      incoming?.cancel();
      outgoing?.cancel();
      if (titleIn) titleIn.cancel();
      if (titleOut) titleOut.cancel();
    };
  }, [screen, departing, activeTab]);
  const renderPage = (page: Screen) => {
    switch (tabFor(page)) {
      case 'matrix':
        return <MobileMatrix onCreate={(priority, origin) => openTask(undefined, origin, priority)} onOpenTask={openTask} />;
      case 'focus':
        return <MobileFocus focusRequest={focusRequest} />;
      case 'countdown':
        return (
          <MobileCountdown
            active={page === screen}
            section={page === 'habits' ? '打卡' : '倒计时'}
            setSection={(name) => select(name === '打卡' ? 'habits' : 'events')}
          />
        );
      case 'stats':
        return <MobileStats active={activeTab === 'stats'} />;
      case 'tasks':
      default:
        return (
          <MobileTasks
            query={query} onQueryChange={setQuery}
            backProgress={screen === 'lists' && page === screen && group && drag > 0 ? Math.min(1, drag / innerWidth) : 0}
            onOpenTask={openTask}
            activeFilter={page === 'lists' && group ? group : page}
            onFilter={filter}
            onFocus={focusTask}
          />
        );
    }
  };

  const neighbor = drag ? screens[screens.indexOf(screen) - Math.sign(drag)] : undefined;
  const sub = !!neighbor && tabFor(neighbor) === activeTab;
  const fraction = Math.min(1, Math.abs(drag) / innerWidth);
  const second = neighbor || departing;
  const activeIndex = tabOrder.indexOf(activeTab);
  const swipePosition = neighbor && !sub
    ? activeIndex + (tabOrder.indexOf(tabFor(neighbor)) - activeIndex) * fraction
    : undefined;
  function release(cancelled: boolean, time: number) {
    const start = touch.current, dx = dragValue.current;
    touch.current = null;
    dragValue.current = 0;
    setDrag(0);
    setPull(0);
    if (!start || document.querySelector('.glass-menu')) return;
    if (!cancelled && pull >= 55 && !refreshing) {
      setRefreshing(true);
      window.dispatchEvent(new Event('ticktock:refresh-' + activeTab));
      const refresh = activeTab === 'tasks' || activeTab === 'matrix' ? reloadData() : Promise.resolve();
      void Promise.allSettled([refresh, new Promise(resolve => setTimeout(resolve, 550))]).then(() => setRefreshing(false));
      return;
    }
    if (!dx) return;
    const step = -Math.sign(dx);
    const next = screens[screens.indexOf(screen) + step];
    const speed = time - start.time < 100 ? start.velocity : 0;
    const projected = dx + clamp(speed * 150, innerWidth * .45);
    if (!cancelled && projected * Math.sign(dx) >= innerWidth * .32) {
      if (next) select(next, step * innerWidth + dx);
      else if (dx > 0 && screen === 'lists') {
        if (group) navigate(-1);
        else openSettings();
      }
    } else if (next && !reducedMotion()) {
      // Settle both visible pages together, also on cancellation.
      enterOffset.current = dx;
      setDeparting(next);
    }
  }
  return (
    <SettingsAction.Provider value={() => openSettings()}>
      <CountdownAlarms key={identity} identity={identity} />
      <div
        className="mobile-shell relative w-full font-sans" ref={shell}
        {...segments}
        onTouchStart={e => {
          if (e.touches.length > 1) { release(true, e.timeStamp); return; }
          const target = e.target as HTMLElement;
          dragValue.current = 0;
          touch.current =
            target.closest('.mobile-scroll') &&
            !target.closest('input,textarea,select,dialog,[data-list-blocked=true],[contenteditable],[role=menu],[role=dialog],nav,[data-horizontal],.mobile-segments,.task-filter-bar') &&
            !detail && !settings
              ? { x: e.touches[0].clientX, y: e.touches[0].clientY, sampleX: e.touches[0].clientX, time: e.timeStamp, velocity: 0,
                  pull: panel.current !== null && scrollArea(panel.current).scrollTop <= 0 && activeTab !== 'focus' }
              : null;
        }}
        onTouchMove={e => {
          const start = touch.current;
          if (!start || e.touches.length !== 1 || document.querySelector('.glass-menu')) return;
          const dx = clamp(e.touches[0].clientX - start.x, innerWidth), dy = e.touches[0].clientY - start.y;
          if (!dragValue.current && (pull || Math.abs(dy) > 14)) {
            if (start.pull && dy > Math.abs(dx) && panel.current !== null && scrollArea(panel.current).scrollTop <= 0) setPull(Math.min(72, dy / 2));
            else { touch.current = null; setPull(0); }
            return;
          }
          if (!dragValue.current && Math.abs(dx) < 14) return;
          const next = screens[screens.indexOf(screen) - Math.sign(dx)];
          if (!next && (screen !== 'lists' || dx < 0)) {
            dragValue.current = 0;
            setDrag(0);
            return;
          }
          const elapsed = e.timeStamp - start.time;
          if (elapsed > 0) start.velocity = (e.touches[0].clientX - start.sampleX) / elapsed;
          start.time = e.timeStamp;
          start.sampleX = e.touches[0].clientX;
          setDeparting(null);
          if (next) visit(next);
          cancelTap.current = true;
          dragValue.current = dx;
          setDrag(next || group ? dx : 0);
        }}
        onClickCapture={e => {
          if (cancelTap.current && e.detail !== 0) {
            e.preventDefault();
            e.stopPropagation();
            cancelTap.current = false;
          }
        }}
        onTouchCancel={e => release(true, e.timeStamp)}
        onTouchEnd={e => release(false, e.timeStamp)}
      >
        <MobilePageHeader tab={activeTab} next={second && tabFor(second) !== activeTab ? tabFor(second) : undefined}
          progress={neighbor && !sub ? fraction : 0} direction={-Math.sign(drag)} />
        {(pull > 0 || refreshing) && <div className="mobile-refresh" style={{ color: activeTab === 'stats' ? '#0891b2' : undefined, transform: 'translateY(' + (refreshing ? 56 : pull) + 'px)' }}>
          <RefreshCw size={20} className={refreshing ? 'animate-spin' : ''} style={{ transform: 'rotate(' + pull * 5 + 'deg)' }} />
        </div>}
        {visited.map(page => {
          const delta = screens.indexOf(page) - screens.indexOf(screen);
          const preview = neighbor === page;
          const shift = neighbor && (preview || !delta) && drag ? delta * innerWidth + drag : 0;
          const partial = sub || (!!departing && tabFor(departing) === activeTab);
          const fadingAdd = page === 'today' && (screen === 'done' || (screen === 'today' && second === 'done'));
          const index = activeTab === 'tasks' ? screens.indexOf(screen) : screen === 'events' ? 1 : 0;
          return (
            <div
              key={page}
              ref={!delta ? panel : page === departing ? previousPanel : undefined}
              className="mobile-scroll absolute inset-0"
              data-screen={page} data-tab={tabFor(page)} data-sub={partial} data-drag={!!drag} data-fade-add={fadingAdd && partial}
              hidden={delta !== 0 && !preview && page !== departing}
              inert={delta !== 0 || !!detail}
              aria-hidden={delta !== 0 || !!detail}
              style={{
                transform: shift && !partial ? 'translateX(' + shift + 'px)' : undefined,
                '--body-x': shift && partial ? shift + 'px' : undefined,
                '--swipe-slot': sub ? index - drag / innerWidth : undefined,
                '--travel': sub ? fraction : undefined,
                '--fab-scale': fadingAdd ? (screen === 'today' ? 1 - fraction : fraction) : undefined,
              } as CSSProperties}
            >
              {renderPage(page)}
            </div>
          );
        })}
        <GlassTabs activeTab={activeTab} onTabPress={switchTab} swipePosition={swipePosition} />
        <SettingsDrawer view={settings} open={openSettings} back={() => navigate(-1)} />
        <DetailTransition value={detail} origin={taskOrigin}>
          {task => <MobileTaskEditor taskId={task.id} initialPriority={task.priority} onClose={() => navigate(-1)} onFocus={focusTask} />}
        </DetailTransition>
      </div>
    </SettingsAction.Provider>
  );
}
