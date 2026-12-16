import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { collapseDuration, expandEditor, reverseMotion } from './editorMotion';
import { TaskDialog } from './TaskSchedule';
import { DrawerIcon } from './DrawerIcon';
import { tr } from '../language';
import './timer.css';

type DialogProps = {
  title: string;
  source?: DOMRect;
  onClose: () => void;
  busy?: boolean;
  saved?: boolean;
  kind: 'habit' | 'countdown' | 'detail';
  children: ReactNode;
};

export function TimerDialog({ title, source, onClose, busy, saved, kind, children }: DialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const closing = useRef(false);
  const detail = kind === 'detail';
  const motion = useRef<Animation[]>([]);

  useLayoutEffect(() => {
    const host = dialog.current!;
    const box = panel.current!;
    host.showModal();
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return () => host.close();
    const bounds = box.getBoundingClientRect();
    const x = source ? source.x + source.width / 2 - bounds.x - bounds.width / 2 : 0;
    const y = source ? source.y + source.height / 2 - bounds.y - bounds.height / 2 : 0;
    const start = { transform: 'translate(' + x + 'px,' + y + 'px) scale(.14)', opacity: 0 };
    const timing = { duration: 250, easing: 'cubic-bezier(.2,0,.2,1)' };
    motion.current = detail && source ? expandEditor(box, box.firstElementChild as HTMLElement, source) : [
      box.animate([start, { transform: 'none', opacity: 1 }], timing),
      host.animate([{ backgroundColor: 'transparent' }, { backgroundColor: 'rgba(5,13,18,.38)' }], timing),
    ];
    return () => {
      motion.current.forEach(animation => animation.cancel());
      motion.current = [];
      host.close();
    };
  }, [source, detail, confirm]);

  function dismiss() {
    if (closing.current || busy) return;
    closing.current = true;
    reverseMotion(motion.current, detail ? collapseDuration : 180, onClose);
  }
  useLayoutEffect(() => {
    if (saved && !busy) dismiss();
  }, [saved, busy]);

  return createPortal(
    <dialog ref={dialog} aria-label={title} className="timer-dialog" data-detail={detail}
      onCancel={event => { event.preventDefault(); event.stopPropagation(); dismiss(); }}
      onClick={event => { event.stopPropagation(); if (event.target === event.currentTarget) dismiss(); }}>
      <div ref={panel} className={detail ? 'timer-detail' : 'timer-quick'}>
        <div className={detail ? 'timer-detail-content' : 'timer-quick-content'}>
          {detail ? <header className="timer-page-head">
            <button type="button" aria-label={tr('返回')} disabled={busy} onClick={dismiss}><DrawerIcon name="arrow-back" size={22} /></button>
            <h2>{title}</h2><span />
          </header> : <header className="timer-dialog-head">
            <i><DrawerIcon name={kind === 'habit' ? 'checkmark' : 'time-outline'} size={19} /></i><h2>{title}</h2>
            <button type="button" aria-label={tr('取消')} disabled={busy} onClick={dismiss}><DrawerIcon name="close" size={22} /></button>
          </header>}
          {children}
        </div>
      </div>
    </dialog>, document.body,
  );
}

export function DeleteTimer({ title, message, close, remove }: {
  title: string; message: string; close: () => void; remove: () => Promise<void>;
}) {
  return <TaskDialog title={title} className="app-prompt" onClose={close}>
    <h2>{title}</h2><p>{message}</p>
    <footer>
      <button data-cancel onClick={close}>{tr('取消')}</button>
      <button data-danger="true" onClick={() => { close(); void remove(); }}>{tr('删除')}</button>
    </footer>
  </TaskDialog>;
}

export function TimerRetry({ retry, error, loading }: { retry: () => void; error: string; loading: boolean }) {
  return <div className="timer-retry" role="status">
    <p>{loading ? tr('正在重新加载…') : error}</p>
    <button disabled={loading} onClick={retry}>{tr(loading ? '加载中' : '重新加载')}</button>
  </div>;
}
