import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { normalizeTask } from '@/shared/lib/taskUtils';
import { reconcileReminders } from './reminders';

jest.mock('expo-notifications', () => ({
  setNotificationHandler: jest.fn(),
  AndroidImportance: { DEFAULT: 3 },
  SchedulableTriggerInputTypes: { DATE: 'date' },
  setNotificationChannelAsync: jest.fn(),
  getAllScheduledNotificationsAsync: jest.fn(),
  getPermissionsAsync: jest.fn(),
  scheduleNotificationAsync: jest.fn(),
  cancelScheduledNotificationAsync: jest.fn(),
}));

test('remote tasks schedule on a fresh Android device and previous profiles are removed without touching unrelated alarms', async () => {
  const original = Platform.OS;
  Object.defineProperty(Platform,'OS',{value:'android',configurable:true});
  try {
    const time = Date.now() + 3600000;
    const task = normalizeTask({id:'work',title:'周报',reminder:new Date(time).toISOString()});
    jest.mocked(Notifications.getAllScheduledNotificationsAsync).mockResolvedValue([
      {identifier:'ticktock.local.old.work'}, {identifier:'unrelated'},
    ] as Notifications.NotificationRequest[]);
    jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({granted:true} as Notifications.NotificationPermissionsStatus);
    await reconcileReminders('account.new',[task]);
    expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledTimes(1);
    expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith('ticktock.local.old.work');
    expect(Notifications.setNotificationChannelAsync).toHaveBeenCalledWith('local-reminders',expect.anything());
    expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledWith(expect.objectContaining({
      identifier:'ticktock.local.account.new.work',trigger:expect.objectContaining({date:time}),
    }));
    jest.mocked(Notifications.cancelScheduledNotificationAsync).mockClear();
    jest.mocked(Notifications.getAllScheduledNotificationsAsync).mockResolvedValue([
      {identifier:'ticktock.local.account.new.work'},
    ] as Notifications.NotificationRequest[]);
    await reconcileReminders('account.new',null);
    expect(Notifications.cancelScheduledNotificationAsync).not.toHaveBeenCalled();
  } finally { Object.defineProperty(Platform,'OS',{value:original,configurable:true}); }
});
