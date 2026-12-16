import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import MobileAppShell from './MobileAppShell';
import { DetailTransition } from './components/DetailTransition';

vi.mock('./workspace', () => ({ useWorkspace: () => ({ profileId: 'test' }) }));
vi.mock('../store/AuthStore', () => ({ useAuth: () => ({ user: null }) }));
vi.mock('../store/TaskStore', () => ({ useTaskStore: () => ({}) }));
vi.mock('./SettingsDrawer', () => ({ SettingsDrawer: () => null }));
vi.mock('./pages/MobileCountdown', () => ({ default: () => null, CountdownAlarms: () => null }));
vi.mock('./pages/MobileFocus', () => ({ default: () => null }));
vi.mock('./pages/MobileStats', () => ({ default: () => null }));
vi.mock('./pages/MobileTasks', () => ({
  default: ({ onFilter }: { onFilter: (id: string) => void }) =>
    createElement('div', null, createElement('main', null,
      createElement('button', { onClick: () => onFilter('done') }, 'Done'))),
}));

let root: Root;
let node: HTMLDivElement;
const motions: {
  target: Element; frames: Keyframe[]; timing: KeyframeAnimationOptions;
  onfinish: (() => void) | null; cancel: ReturnType<typeof vi.fn>;
}[] = [];
const animate = Element.prototype.animate;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.stubGlobal('performance', { now: () => 0, getEntriesByType: () => [] });
  motions.length = 0;
  Element.prototype.animate = function (frames, timing) {
    const motion = { target: this, frames: frames as Keyframe[], timing: timing as KeyframeAnimationOptions,
      onfinish: null, cancel: vi.fn() };
    motions.push(motion);
    return motion as unknown as Animation;
  };
  node = document.createElement('div');
  document.body.append(node);
  root = createRoot(node);
});

afterEach(async () => {
  await act(async () => root.unmount());
  node.remove();
  Element.prototype.animate = animate;
  vi.unstubAllGlobals();
});

const mount = () => act(async () => {
  root.render(createElement(MemoryRouter, null, createElement(MobileAppShell)));
});
const click = (selector: string) => act(async () => { node.querySelector<HTMLElement>(selector)!.click(); });

it.each(['nav button[aria-label="统计"]', 'main button'])('holds the outgoing frame until hidden after clicking %s', async selector => {
  await mount();
  const today = node.querySelector<HTMLElement>('[data-screen="today"]')!;
  await click(selector);
  expect(today.hidden).toBe(false);
  const outgoing = motions.find(m => today.contains(m.target))!;
  expect(outgoing.timing.fill).toBe('both');
  expect(outgoing.frames.at(-1)?.transform).toBe('translateX(-' + innerWidth + 'px)');
  await act(async () => { motions.find(m => m.onfinish)!.onfinish!(); });
  expect(today.hidden).toBe(true);
  expect(outgoing.cancel).toHaveBeenCalledOnce();
});

it('reverses at the displayed position and detaches the interrupted completion handler', async () => {
  await mount();
  await click('nav button[aria-label="统计"]');
  const previous = motions.find(m => m.onfinish)!;
  const today = node.querySelector<HTMLElement>('[data-screen="today"]')!;
  today.getBoundingClientRect = () => new DOMRect(-121, 0, innerWidth, innerHeight);
  await click('nav button[aria-label="任务"]');
  expect(previous.onfinish).toBeNull();
  expect(previous.cancel).toHaveBeenCalledOnce();
  expect(motions.find(m => m.onfinish)!.frames[0].transform).toBe('translateX(-121px)');
});

it('keeps the closing detail transparent through removal, then releases its animations', async () => {
  const render = (value?: string) => act(async () => {
    root.render(createElement(DetailTransition<string>, { value, children: title => title }));
  });
  await render('Task');
  await render();
  const exit = motions.filter(m => m.timing.direction === 'reverse');
  const fade = exit.find(m => m.frames[0].opacity === 0)!;
  expect(fade.timing.fill).toBe('both');
  await act(async () => { exit.find(m => m.onfinish)!.onfinish!(); });
  expect(node.childElementCount).toBe(0);
  expect(fade.cancel).toHaveBeenCalledOnce();
});
