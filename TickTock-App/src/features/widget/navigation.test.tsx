import { act, render } from '@testing-library/react-native';
import WidgetNavigationBridge from './WidgetNavigationBridge';
import WidgetTaskIntent from './WidgetTaskIntent';
import { useWidgetNavigation, type WidgetNavigation } from './navigation';

const mockRouter = { dismissTo: jest.fn(), navigate: jest.fn(), push: jest.fn(), replace: jest.fn() };
const mockOpen = jest.fn();
const mockAuth = {loading: false, syncPending: false, privacyAccepted: true, localId: 'p1', isAuthenticated: false, user: null};
const mockWorkspace = {hydrated: false, tasks: [{id: 'one', groupId: 'work', deleted: false}], groups: [{id:'work'}]};
let mockPath = '/login';
let mockSection = '(auth)';
let mockIntent: WidgetNavigation | null = null;
let mockSignal: (() => void) | undefined;

jest.mock('expo-router', () => ({
  usePathname: () => mockPath, useRouter: () => mockRouter,
  useSegments: () => mockPath.startsWith('/filter/') ? [mockSection, 'filter', '[filter]', '[taskId]']
    : ['/tasks', '/focus', '/stats'].includes(mockPath) ? [mockSection, '(tabs)'] : [mockSection],
}));
jest.mock('./native', () => ({todayWidget: {
  takeNavigation: () => { const request = mockIntent; mockIntent = null; return request; },
  addListener: (_: string, signal: () => void) => { mockSignal = signal; return {remove: () => { mockSignal = undefined; }}; },
}}));
jest.mock('@/state/auth/useAuthStore', () => ({useAuthStore: (select: Function) => select(mockAuth)}));
jest.mock('@/state/workspace/useWorkspaceStore', () => ({
  useWorkspaceStore: Object.assign((select: Function) => select(mockWorkspace), {getState: () => mockWorkspace}),
}));
jest.mock('@/state/ui/useUIStore', () => ({useUIStore: {setState: jest.fn()}}));
jest.mock('@/shared/lib/workspaceResume', () => ({cancelRestoredPath: jest.fn(), useViewState: {setState: jest.fn()}}));
jest.mock('@/features/tasks/components/TaskInputDialog', () => ({useOpenTaskInput: () => mockOpen}));

const app = () => <><WidgetNavigationBridge/><WidgetTaskIntent/></>;
const create: WidgetNavigation = {action: 'create', owner: 'local:p1', id: ''};

beforeEach(() => {
  jest.clearAllMocks();
  useWidgetNavigation.setState({pending: null, ready: null});
  mockIntent = null;
  mockPath = '/tasks';
  mockSection = '(workspace)';
  mockAuth.localId = 'p1';
  mockAuth.loading = false;
  mockWorkspace.hydrated = true;
});

it('carries a cold title tap through sign-in, start-page restoration, and task hydration', () => {
  mockIntent = {action: 'detail', owner: 'local:p1', id: 'one'};
  mockPath = '/login';
  mockSection = '(auth)';
  mockAuth.localId = '';
  mockWorkspace.hydrated = false;
  const view = render(app());
  expect(mockRouter.dismissTo).not.toHaveBeenCalled();
  mockAuth.localId = 'p1';
  mockPath = '/';
  mockSection = 'index';
  view.rerender(app());
  expect(mockRouter.dismissTo).not.toHaveBeenCalled();
  mockPath = '/stats';
  mockSection = '(workspace)';
  view.rerender(app());
  expect(mockRouter.navigate).toHaveBeenCalledWith('/tasks');
  mockPath = '/tasks';
  view.rerender(app());
  expect(mockRouter.push).not.toHaveBeenCalled();
  mockWorkspace.hydrated = true;
  view.rerender(app());
  expect(mockRouter.push).toHaveBeenCalledWith({pathname: '/filter/[filter]/[taskId]', params: {filter: 'today', taskId: 'one'}});
  act(() => mockSignal?.());
  expect(mockRouter.push).toHaveBeenCalledTimes(1);
});

it('opens the quick form once per warm plus tap, including repeated taps from today', () => {
  mockPath = '/focus';
  const view = render(app());
  act(() => { mockIntent = create; mockSignal?.(); });
  expect(mockRouter.navigate).toHaveBeenCalledWith('/tasks');
  expect(mockOpen).not.toHaveBeenCalled();
  mockPath = '/tasks';
  view.rerender(app());
  expect(mockOpen).toHaveBeenCalledWith({kind:'createTask'});
  act(() => mockSignal?.());
  expect(mockOpen).toHaveBeenCalledTimes(1);
  act(() => { mockIntent = {...create}; mockSignal?.(); });
  expect(mockOpen).toHaveBeenCalledTimes(2);
});

it('opens tasks in the selected list and adds new tasks to that list after hydration', () => {
  mockWorkspace.hydrated = false;
  mockIntent = {...create, groupId: 'work', scope: 'group:work'};
  const view = render(app());
  expect(mockOpen).not.toHaveBeenCalled();
  mockWorkspace.hydrated = true;
  view.rerender(app());
  expect(mockOpen).toHaveBeenCalledWith({kind: 'createTask', groupId: 'work'});
  act(() => { mockIntent = {...create, action: 'detail', id:'one', groupId: 'work'}; mockSignal?.(); });
  expect(mockRouter.push).toHaveBeenCalledWith({pathname:'/list/[listId]/task/[taskId]', params:{listId:'work', taskId:'one'}});
  act(() => { mockIntent = {...create, groupId:'removed'}; mockSignal?.(); });
  expect(mockOpen).toHaveBeenCalledTimes(1);
});

it('opens an all-pending item outside of the Today filter', () => {
  mockIntent = {...create, action: 'detail', id:'one', scope: 'all'};
  render(app());
  expect(mockRouter.push).toHaveBeenCalledWith({pathname:'/task/[id]', params:{id:'one'}});
});

it('discards taps for another profile or a deleted task', () => {
  mockIntent = {...create, owner:'local:p2'};
  render(app());
  expect(useWidgetNavigation.getState().pending).toBeNull();
  expect(mockOpen).not.toHaveBeenCalled();
  act(() => { mockIntent = {action:'detail', owner:'local:p1', id:'deleted'}; mockSignal?.(); });
  expect(useWidgetNavigation.getState().pending).toBeNull();
  expect(mockRouter.push).not.toHaveBeenCalled();
});

it('returns from a detail page when the desktop heading is tapped', () => {
  mockPath = '/filter/today/one';
  mockIntent = {action: 'today', owner: 'local:p1', id: ''};
  const view = render(app());
  expect(mockRouter.dismissTo).toHaveBeenCalledWith('/tasks');
  expect(mockRouter.navigate).not.toHaveBeenCalled();
  mockPath = '/tasks';
  view.rerender(app());
  expect(useWidgetNavigation.getState().pending).toBeNull();
  expect(mockOpen).not.toHaveBeenCalled();
  expect(mockRouter.push).not.toHaveBeenCalled();
});

it('switches directly between two task details using a single stack transition', () => {
  mockPath = '/filter/today/another';
  mockIntent = {action: 'detail', owner: 'local:p1', id: 'one'};
  mockWorkspace.hydrated = false;
  const view = render(app());
  expect(mockRouter.dismissTo).not.toHaveBeenCalled();
  expect(mockRouter.replace).not.toHaveBeenCalled();
  mockWorkspace.hydrated = true;
  view.rerender(app());
  expect(mockRouter.replace).toHaveBeenCalledWith({pathname: '/filter/[filter]/[taskId]', params: {filter: 'today', taskId: 'one'}});
  expect(mockRouter.dismissTo).not.toHaveBeenCalled();
  expect(mockRouter.push).not.toHaveBeenCalled();
  expect(useWidgetNavigation.getState().pending).toBeNull();
});
