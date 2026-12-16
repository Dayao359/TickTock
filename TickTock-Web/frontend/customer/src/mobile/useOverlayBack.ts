import { useEffect, useRef } from 'react';

// The drawer, full task routes and list details already have Router entries.
// Transient dialogs (including nested pickers) share one extra Back step.
const overlay = 'dialog[open]:not(.workspace-drawer), .menu-backdrop';
const marker = 'ticktockOverlay';
const selection = '.mobile-scroll:not([hidden]):not([inert]) .list-layer:not([inert]) [data-exit-selection]';

function batchButton() {
  return history.state?.usr?.mobileDrawer ? null : document.querySelector<HTMLButtonElement>(selection);
}

// An explicit section change leaves both selection mode and the list route.
export function listBackSteps() {
  return history.state?.[marker] && batchButton() ? -2 : -1;
}

export function useOverlayBack() {
  const leavingList = useRef(false);
  useEffect(() => {
    let armed = false;
    let removing = false;
    let key: string | undefined;
    let url = '';
    let frame = 0;

    function sync() {
      if (removing || leavingList.current) return;
      const state = history.state;
      if (state?.key !== key) armed = false;
      const visible = document.querySelector(overlay) || batchButton();
      if (state?.[marker]) {
        armed = true;
        key = state.key;
        url = location.href;
        if (!visible) {
          // A button or native dialog cancel has already dismissed the last layer.
          removing = true;
          history.back();
        }
      } else if (visible && !armed) {
        key = state?.key;
        url = location.href;
        history.pushState({ ...state, [marker]: true }, '', url);
        armed = true;
      }
    }

    function onBack(event: PopStateEvent) {
      leavingList.current = false;
      const consume = armed && !event.state?.[marker] && event.state?.key === key && location.href === url;
      const silent = removing;
      armed = removing = false;
      if (!consume) {
        if (event.state?.[marker]) frame = requestAnimationFrame(sync);
        return;
      }
      // This wasn't a route change. Do not flush the underlying task editor.
      event.stopImmediatePropagation();
      const top = Array.from(document.querySelectorAll<HTMLElement>(overlay)).at(-1);
      if (!silent && !top) batchButton()?.click();
      if (!silent && top) {
        if (top instanceof HTMLDialogElement) {
          const cancel = new Event('cancel', { cancelable: true });
          if (top.dispatchEvent(cancel)) top.close();
        } else {
          top.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        }
      }
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(sync);
    }

    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || document.querySelector('dialog[open], .menu-backdrop')) return;
      const button = batchButton();
      if (button) { event.preventDefault(); button.click(); }
    }

    // Native showModal/close changes the open attribute. Long-press menus
    // are direct body portals and some dialogs are unmounted while still open.
    const observer = new MutationObserver(records => {
      if (armed || records.some(r => r.type === 'attributes' || r.target === document.body)) sync();
    });
    observer.observe(document.body, { attributes: true, attributeFilter: ['open', 'data-exit-selection', 'hidden', 'inert'], childList: true, subtree: true });
    window.addEventListener('popstate', onBack, true);
    window.addEventListener('keydown', escape, true);
    sync();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener('popstate', onBack, true);
      window.removeEventListener('keydown', escape, true);
    };
  }, []);

  // Mark the traversal before switching segments. Hiding the list synchronously
  // would otherwise make the observer pop the same selection a second time.
  return function leaveList(navigate: (steps: number) => void) {
    const steps = listBackSteps();
    leavingList.current = true;
    navigate(steps);
  };
}
