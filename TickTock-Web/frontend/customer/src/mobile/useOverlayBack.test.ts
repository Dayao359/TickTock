import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { listBackSteps, useOverlayBack } from './useOverlayBack';

const leave = vi.fn();
function Host() {
  const leaveList = useOverlayBack();
  return createElement('button', { onClick: () => leaveList(leave) }, 'Today');
}

let root: Root;
let container: HTMLDivElement;
const route = { idx: 2, key: 'editor', usr: { mobileTask: { id: 't1' } } };
const pageBack = vi.fn();

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  history.replaceState(route, '');
  pageBack.mockClear();
  window.addEventListener('popstate', pageBack);
  container = document.createElement('div');
  root = createRoot(container);
  await act(async () => { root.render(createElement(Host)); });
});

afterEach(async () => {
  await act(async () => { root.unmount(); });
  window.removeEventListener('popstate', pageBack);
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function show(name: string) {
  const layer = document.createElement('dialog');
  layer.className = name;
  document.body.append(layer);
  layer.addEventListener('cancel', event => {
    event.preventDefault();
    layer.remove();
  });
  layer.open = true;
  return layer;
}

it('consumes Back only for the top picker and leaves the editor route intact', async () => {
  const schedule = show('task-schedule');
  const choices = show('prefs-popover');
  await vi.waitFor(() => expect(history.state.ticktockOverlay).toBe(true));
  history.back();
  await vi.waitFor(() => {
    expect(choices.isConnected).toBe(false);
    expect(history.state.ticktockOverlay).toBe(true);
  });
  expect(schedule.isConnected).toBe(true);
  history.back();
  await vi.waitFor(() => expect(schedule.isConnected).toBe(false));
  expect(history.state).toEqual(route);
  expect(pageBack).not.toHaveBeenCalled();
});

it('removes the extra step after a button closes a dialog and ignores the routed drawer', async () => {
  const drawer = show('workspace-drawer');
  const choices = show('avatar-source');
  await vi.waitFor(() => expect(history.state.ticktockOverlay).toBe(true));
  choices.remove();
  await vi.waitFor(() => expect(history.state).toEqual(route));
  expect(drawer.isConnected).toBe(true);
  expect(pageBack).not.toHaveBeenCalled();
});

it('leaves batch selection before leaving a task list', async () => {
  const list = document.createElement('div');
  list.className = 'mobile-scroll';
  list.innerHTML = '<div class="list-layer"><button>cancel selection</button></div>';
  document.body.append(list);
  const cancel = list.querySelector('button')!;
  cancel.onclick = () => cancel.removeAttribute('data-exit-selection');
  cancel.setAttribute('data-exit-selection', 'true');
  await vi.waitFor(() => expect(listBackSteps()).toBe(-2));
  history.back();
  await vi.waitFor(() => expect(cancel.hasAttribute('data-exit-selection')).toBe(false));
  expect(listBackSteps()).toBe(-1);
  expect(pageBack).not.toHaveBeenCalled();
});

it('does not pop an extra route when a section switch hides batch controls', async () => {
  const list = document.createElement('div');
  list.className = 'mobile-scroll';
  list.innerHTML = '<div class="list-layer"><button data-exit-selection="true">cancel</button></div>';
  document.body.append(list);
  await vi.waitFor(() => expect(listBackSteps()).toBe(-2));
  const back = vi.spyOn(history, 'back').mockImplementation(() => {});
  leave.mockImplementationOnce(() => { list.hidden = true; });
  await act(async () => { container.querySelector('button')!.click(); });
  expect(leave).toHaveBeenCalledWith(-2);
  expect(back).not.toHaveBeenCalled();
});
