import { useEffect, useRef } from 'react';
import { tr } from '../mobile/language';
import { useTaskStore } from '../store/TaskStore';

type ShowToast = (message: string, type?: 'success' | 'info' | 'error') => void;

async function notify(id: string, task: string, showToast: ShowToast) {
  const title = tr('TickTock 提醒');
  const body = tr('任务「{0}」提醒时间已到', task);
  if ('Notification' in window && Notification.permission === 'granted') {
    try {
      const options = { body, icon: '/ticktock-192.png', tag: id };
      if (navigator.serviceWorker?.controller) {
        const registration = await navigator.serviceWorker.ready;
        await registration.showNotification(title, options);
      } else new Notification(title, options);
      return;
    } catch {
      // Some browsers grant permission but only allow service worker notifications.
    }
  }
  showToast(body, 'info');
}

export function useReminderChecker(showToast: ShowToast) {
  const { tasks, markReminderFired } = useTaskStore();
  const delivered = useRef(new Map<string, number>());

  useEffect(() => {
    const reminders = new Map<string, number>();
    for (const task of tasks) {
      if (!task.reminder || task.completed || task.deleted) continue;
      const deadline = Date.parse(task.reminder);
      if (Number.isFinite(deadline)) reminders.set(task.id, deadline);
    }
    // Keep deduplication through optimistic updates and their possible rollback.
    for (const [id, when] of delivered.current) {
      if (reminders.get(id) !== when) delivered.current.delete(id);
    }
    let timeout: number;
    function check() {
      window.clearTimeout(timeout);
      const now = Date.now();
      let next = Infinity;
      for (const task of tasks) {
        const deadline = reminders.get(task.id);
        if (deadline === undefined || task.reminderFired || delivered.current.get(task.id) === deadline) continue;
        if (deadline > now) {
          next = Math.min(next, deadline);
          continue;
        }
        delivered.current.set(task.id, deadline);
        void markReminderFired(task.id);
        void notify(task.id, task.title, showToast);
      }
      // Wake at the nearest deadline. Recheck long waits in case the wall clock moves.
      if (Number.isFinite(next)) timeout = window.setTimeout(check, Math.min(60_000, Math.max(0, next - Date.now())));
    }
    const resume = () => { if (document.visibilityState === 'visible') check(); };
    check();
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('pageshow', check);
    window.addEventListener('focus', check);
    return () => {
      window.clearTimeout(timeout);
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('pageshow', check);
      window.removeEventListener('focus', check);
    };
  }, [tasks, markReminderFired, showToast]);
}
