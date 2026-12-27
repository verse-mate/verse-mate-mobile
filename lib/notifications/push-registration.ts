/**
 * Imperative push-token registration lifecycle (GH-281).
 *
 * Separated from the hook so Settings + AuthContext can drive register/unregister
 * without importing a React hook. All backend calls are best-effort.
 */
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { analytics } from '@/lib/analytics';
import { AnalyticsEvent } from '@/lib/analytics/types';
import { oneAtATime } from '@/utils/one-at-a-time';
import {
  ensureFriendsActivityChannel,
  isGranted,
  requestNotificationPermission,
} from './notification-permission';
import { type DeviceWishes, registerDeviceToken, unregisterDeviceToken } from './push-api';
import {
  clearStoredPushToken,
  friendsActivityChoiceOf,
  getStoredPushToken,
  isDailyVerseNotificationEnabled,
  setDailyVerseNotificationEnabled,
  setStoredPushToken,
  wasDailyVerseChosen,
} from './push-token-storage';

/** Who is signed in, or null */
type Account = string | null;

function getProjectId(): string | undefined {
  return (
    Constants.expoConfig?.extra?.eas?.projectId ??
    Constants.easConfig?.projectId ??
    undefined
  );
}

function currentPlatform(): 'ios' | 'android' {
  return Platform.OS === 'ios' ? 'ios' : 'android';
}

async function wishesOf(account: Account): Promise<DeviceWishes> {
  return {
    dailyVerse: await isDailyVerseNotificationEnabled(),
    friendsActivity: account !== null && (await friendsActivityChoiceOf(account)) === 'on',
  };
}

export const TOKEN_LIMIT_MS = 15_000;

let sessionsEnded = 0;
let stopWaiting = () => {};

/** Taken when something is asked for: it says later whether the session it was asked in goes on */
export function thisSession(): () => boolean {
  const before = sessionsEnded;
  return () => sessionsEnded === before;
}

function endSession() {
  sessionsEnded += 1;
  stopWaiting();
}

/** iOS never answers when it cannot reach Apple's push service, so this wait has an end */
async function tokenInTime(): Promise<string | null> {
  const projectId = getProjectId();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const end = new Promise<null>((resolve) => {
    stopWaiting = () => resolve(null);
    timer = setTimeout(stopWaiting, TOKEN_LIMIT_MS);
  });
  const asked = Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
  return Promise.race([asked.then(({ data }) => data), end]).finally(() => clearTimeout(timer));
}

/**
 * Acquire the Expo push token, register it with the backend, and persist it
 * (so logout can unregister it). Returns whether the backend has it.
 */
async function register(wishes: DeviceWishes, goesOn: () => boolean): Promise<boolean> {
  if (!goesOn()) return false;
  try {
    if (wishes.friendsActivity) await ensureFriendsActivityChannel();
    const token = goesOn() ? await tokenInTime() : null;
    if (!token) return false;
    await setStoredPushToken(token);
    return await registerDeviceToken(token, currentPlatform(), wishes);
  } catch (error) {
    console.warn('[notifications] token registration failed:', error);
    return false;
  }
}

async function giveUpToken(): Promise<boolean> {
  const token = await getStoredPushToken();
  if (!token) return true;
  if (!(await unregisterDeviceToken(token))) return false;
  await clearStoredPushToken();
  return true;
}

/** `expo-notifications` registers the phone again at every start, unless it is told not to */
async function stopTakingPushes(): Promise<void> {
  await clearStoredPushToken();
  await Notifications.setAutoServerRegistrationEnabledAsync(false);
  await Notifications.unregisterForNotificationsAsync();
}

/** So that what the backend hears last is what was chosen last */
const inTurn = oneAtATime();

/**
 * Tell the backend what this phone wants now, or take the phone off its list when it wants
 * nothing. What was asked in a session that ended since is dropped. Returns whether the backend
 * was told.
 */
export async function registerThisPhone(
  account: Account,
  goesOn = thisSession()
): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  return inTurn(async () => {
    const wishes = await wishesOf(account);
    return wishes.dailyVerse || wishes.friendsActivity ? register(wishes, goesOn) : giveUpToken();
  });
}

/**
 * The daily verse is on by default and waits for the phone to allow notifications. When they are
 * allowed for something else, a verse that was not coming goes on not coming.
 */
export async function keepDailyVerseAsItIs(): Promise<void> {
  const coming = (await getStoredPushToken()) !== null;
  if (!coming && !(await wasDailyVerseChosen())) await setDailyVerseNotificationEnabled(false);
}

/**
 * On login/app-entry, for a user who wants the daily verse (D-5) or friends' activity:
 *  - permission already granted → register;
 *  - never asked (UNDETERMINED), daily verse only → prompt once (spec: "request once after
 *    login/onboarding, not a cold-launch nag"), then register if granted;
 *  - previously denied → do nothing (respect the choice; re-enabling goes
 *    through Settings, which deep-links to OS settings).
 * Without this, the default-ON opt-in would never activate for users who
 * never open Settings (R-001).
 *
 * Returns false when the backend should know something and could not be told.
 */
export async function maybeRegisterOnLogin(account: Account): Promise<boolean> {
  if (Platform.OS === 'web') return true;
  const { dailyVerse, friendsActivity } = await wishesOf(account);
  if (!dailyVerse && !friendsActivity) return registerThisPhone(account);

  const perms = await Notifications.getPermissionsAsync();
  if (isGranted(perms)) return registerThisPhone(account);
  if (dailyVerse && perms.status === Notifications.PermissionStatus.UNDETERMINED) {
    if (await requestNotificationPermission()) return registerThisPhone(account);
    analytics.track(AnalyticsEvent.NOTIFICATION_PERMISSION_DENIED, {});
  }
  return true;
}

/** Settings toggle ON: prompt if needed, register, persist. Returns whether granted. */
export async function enableDailyVerseNotifications(account: Account): Promise<boolean> {
  const granted = await requestNotificationPermission();
  if (!granted) {
    analytics.track(AnalyticsEvent.NOTIFICATION_PERMISSION_DENIED, {});
    return false;
  }
  await setDailyVerseNotificationEnabled(true);
  await registerThisPhone(account);
  analytics.track(AnalyticsEvent.NOTIFICATION_ENABLED, {});
  return true;
}

/** Settings toggle OFF: persist the opt-out and tell the backend. */
export async function disableDailyVerseNotifications(account: Account): Promise<void> {
  await setDailyVerseNotificationEnabled(false);
  await registerThisPhone(account);
  analytics.track(AnalyticsEvent.NOTIFICATION_DISABLED, {});
}

/**
 * Logout: unregister the stored token while the session (access token) is still
 * valid. Must be called BEFORE the auth tokens are cleared (D-15). When the backend
 * cannot be told, the phone stops taking pushes itself, until the next registration.
 */
export async function unregisterPushOnLogout(): Promise<void> {
  endSession();
  await inTurn(async () => {
    if (await giveUpToken()) return;
    await stopTakingPushes();
  });
}

/**
 * For a session that ended on its own, when the backend can no longer be told: the next person to
 * use this phone does not read what this one's friends do.
 */
export async function stopFriendsNoticesOf(account: string): Promise<void> {
  endSession();
  if ((await friendsActivityChoiceOf(account)) === 'on') await inTurn(stopTakingPushes);
}
