import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { Feedback } from './Feedback';

it('opens only fixed public URLs and offers copying only for a configured group', async () => {
  const host = document.createElement('div');
  const root = createRoot(host);
  const writeText = vi.fn().mockResolvedValue(undefined);
  const number = '1'.repeat(8);
  const qr = 'data:image/png;base64,' + btoa('fixture');
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const descriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  try {
    act(() => root.render(createElement(Feedback, { group: { number: '', qr } })));
    expect(host.querySelector('details, img, button')).toBeNull();
    const links = Array.from(host.querySelectorAll('a'));
    expect(links.map(a => a.href)).toEqual(['/new?template=feature.yml', '/new?template=bug.yml', '']
      .map(path => 'https://github.com/Dayao359/TickTock/issues' + path));
    expect(links.every(a => a.target === '_blank' && a.rel.includes('noreferrer'))).toBe(true);
    act(() => root.render(createElement(Feedback, { group: { number, qr } })));
    host.querySelector('summary')!.click();
    expect(host.querySelector('img')!.src).toBe(qr);
    await act(async () => host.querySelector('button')!.click());
    expect(writeText).toHaveBeenCalledWith(number);
    expect(host.textContent).toContain('已复制群号');
    writeText.mockRejectedValueOnce(new Error('denied'));
    await act(async () => host.querySelector('button')!.click());
    expect(host.textContent).toContain('请手动选择群号复制');
    act(() => { host.querySelector('img')!.dispatchEvent(new Event('error')); });
    expect(host.querySelector('img')).toBeNull();
    expect(host.textContent).toContain(number);
  } finally {
    act(() => root.unmount());
    if (descriptor) Object.defineProperty(navigator, 'clipboard', descriptor);
    else Reflect.deleteProperty(navigator, 'clipboard');
    vi.unstubAllGlobals();
  }
});
