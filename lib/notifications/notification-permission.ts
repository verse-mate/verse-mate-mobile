/**
 * OS notification permission helpers (GH-281).
 */
import * as Notifications from 'expo-notifications';
import { AndroidImportance, IosAuthorizationStatus } from 'expo-notifications';
import { Platform } from 'react-native';

/** Android requires a channel before notifications display; safe to call repeatedly. */
export async function ensureAndroidChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync('default', {
    name: 'Daily Verse',
    importance: AndroidImportance.DEFAULT,
  });
}

export async function ensurePlanReminderChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync('plan-reminders', {
    name: 'Reading plan reminders',
    importance: AndroidImportance.DEFAULT,
  });
}

export async function ensureFriendsActivityChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync('friends-activity', {
    name: 'Friends’ activity',
    importance: AndroidImportance.DEFAULT,
  });
}

/** Treats iOS provisional/ephemeral authorization as granted (like the OS does). */
export function isGranted(
  status: Notifications.NotificationPermissionsStatus,
): boolean {
  if (status.granted) return true;
  const iosStatus = status.ios?.status;
  return (
    iosStatus === IosAuthorizationStatus.AUTHORIZED ||
    iosStatus === IosAuthorizationStatus.PROVISIONAL ||
    iosStatus === IosAuthorizationStatus.EPHEMERAL
  );
}

/** Requests permission (creating the Android channel first). Returns whether granted. */
export async function requestNotificationPermission(): Promise<boolean> {
  await ensureAndroidChannel();
  const status = await Notifications.requestPermissionsAsync({
    ios: { allowAlert: true, allowBadge: true, allowSound: true },
  });
  return isGranted(status);
}
