import { t as tr } from '@/shared/i18n';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { workspaceGeneration } from './context';
import type { Task } from '@/shared/types';
const prefix = 'ticktock.local.';
Notifications.setNotificationHandler({
  handleNotification: async (n) => {
    const own = n.request.identifier.startsWith(prefix);
    return {
      shouldShowBanner: own,
      shouldShowList: own,
      shouldPlaySound: false,
      shouldSetBadge: false,
    };
  },
});
async function configureReminderChannel() {
  if (Platform.OS === 'android')
    await Notifications.setNotificationChannelAsync('local-reminders', {
      name: tr("任务提醒"),
      importance: Notifications.AndroidImportance.DEFAULT,
    });
}
export async function allowReminders() {
  await configureReminderChannel();
  return (await Notifications.requestPermissionsAsync()).granted;
}
let lastJob: Promise<void> = Promise.resolve();
export function reconcileReminders(profile: string | null, tasks: Task[] | null) {
  const generation = workspaceGeneration;
  const run = async () => {
    if (generation !== workspaceGeneration) return;
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    const wanted = new Map<string, { time: number; title: string }>();
    if (profile && tasks) {
      for (const t of tasks
        .filter(
          (t) =>
            !t.completed && !t.deleted && !t.reminderFired && Date.parse(t.reminder) > Date.now(),
        )
        .sort((a, b) => Date.parse(a.reminder) - Date.parse(b.reminder))
        .slice(0, 60)) {
        wanted.set(prefix + profile + '.' + t.id, { time: Date.parse(t.reminder), title: t.title });
      }
    }
    for (const old of scheduled) {
      if (!old.identifier.startsWith(prefix)) continue;
      // Before hydration keep this account's offline notifications, but clear the previous account's.
      if (!tasks && profile && old.identifier.startsWith(prefix + profile + '.')) continue;
      const target = wanted.get(old.identifier);
      if (target && target.time === old.content.data?.time && target.title === old.content.title && old.content.body === tr("任务提醒"))
        wanted.delete(old.identifier);
      else await Notifications.cancelScheduledNotificationAsync(old.identifier);
    }
    if (wanted.size && (await Notifications.getPermissionsAsync()).granted) {
      // Restoring a backup or signing in may introduce reminders before this device opens the editor.
      await configureReminderChannel();
      for (const [identifier, { time, title }] of wanted) {
        if (generation !== workspaceGeneration) return;
        await Notifications.scheduleNotificationAsync({
          identifier,
          content: { title, body: tr("任务提醒"), data: { time } },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: time,
            channelId: 'local-reminders',
          },
        });
      }
    }
  };
  lastJob = lastJob.then(run, run);
  return lastJob;
}
