import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { trackReadingPlanReminderOpened } from '@/lib/analytics/reading-plan-events';
import { ensurePlanReminderChannel, isGranted } from '@/lib/notifications/notification-permission';
import { toPlanStoreError } from '@/lib/reading-plans/errors';
import {
  apiPlanProgressStore,
  localToday,
  type PlanProgressStore,
} from '@/lib/reading-plans/progress-store';
import type { Run } from '@/lib/reading-plans/types';

export const PLAN_REMINDER_LIMIT = 8;
export const PLAN_REMINDER_DAYS = 7;
export const PLAN_REMINDER_CHANNEL = 'plan-reminders';

const IDENTIFIER_PREFIX = 'plan-reminder:';
const SETTINGS_KEY = 'plan-reminders:settings';
const DAY_MS = 24 * 60 * 60 * 1000;

export type ReminderTime = { hour: number; minute: number };
export type SetReminderResult = 'on' | 'limit';
export type PlanReminderData = { subscriptionId: string; slug?: string };

type Settings = Record<string, ReminderTime>;
type ReminderRun = Pick<Run, 'subscriptionId' | 'slug' | 'title' | 'status' | 'days'>;
type Context = { store?: PlanProgressStore; now?: Date };

const runPrefix = (subscriptionId: string) => `${IDENTIFIER_PREFIX}${subscriptionId}:`;

async function readSettings(): Promise<Settings> {
  try {
    const raw = await AsyncStorage.getItem(SETTINGS_KEY);
    return raw ? (JSON.parse(raw) as Settings) : {};
  } catch {
    return {};
  }
}

async function writeSettings(settings: Settings): Promise<void> {
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

async function cancelScheduled(prefix: string): Promise<void> {
  const pending = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    pending
      .filter((request) => request.identifier.startsWith(prefix))
      .map((request) => Notifications.cancelScheduledNotificationAsync(request.identifier))
  );
}

export function nextQuarterHour(now: Date): ReminderTime {
  const minutes = Math.ceil((now.getHours() * 60 + now.getMinutes()) / 15) * 15;
  return { hour: Math.floor(minutes / 60) % 24, minute: minutes % 60 };
}

export function reminderWindow(run: ReminderRun, time: ReminderTime, now: Date) {
  if (run.status !== 'active') return [];
  const end = now.getTime() + PLAN_REMINDER_DAYS * DAY_MS;
  const days = new Map(run.days.map((day) => [day.date, day]));
  const reminders = [];
  for (let offset = 0; offset <= PLAN_REMINDER_DAYS; offset++) {
    const date = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + offset,
      time.hour,
      time.minute
    );
    if (date.getTime() <= now.getTime() || date.getTime() > end) continue;
    const key = localToday(date);
    const day = days.get(key);
    if (!day || day.complete) continue;
    reminders.push({ identifier: `${runPrefix(run.subscriptionId)}${key}`, date, body: day.title });
  }
  return reminders;
}

async function schedule(run: ReminderRun, time: ReminderTime, now: Date): Promise<void> {
  await cancelScheduled(runPrefix(run.subscriptionId));
  const reminders = reminderWindow(run, time, now);
  if (reminders.length === 0) return;
  await ensurePlanReminderChannel();
  for (const reminder of reminders) {
    await Notifications.scheduleNotificationAsync({
      identifier: reminder.identifier,
      content: {
        title: run.title,
        body: reminder.body,
        data: { subscriptionId: run.subscriptionId, slug: run.slug },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: reminder.date,
        channelId: PLAN_REMINDER_CHANNEL,
      },
    });
  }
}

export async function canAddPlanReminder(subscriptionId: string): Promise<boolean> {
  const settings = await readSettings();
  const others = Object.keys(settings).filter((id) => id !== subscriptionId);
  return others.length < PLAN_REMINDER_LIMIT;
}

export async function setPlanReminder(
  run: ReminderRun,
  time: ReminderTime,
  now: Date = new Date()
): Promise<SetReminderResult> {
  if (!(await canAddPlanReminder(run.subscriptionId))) return 'limit';
  const settings = await readSettings();
  await writeSettings({ ...settings, [run.subscriptionId]: time });
  await schedule(run, time, now);
  return 'on';
}

export async function removePlanReminder(subscriptionId: string): Promise<void> {
  const { [subscriptionId]: removed, ...rest } = await readSettings();
  if (!removed) return;
  await writeSettings(rest);
  await cancelScheduled(runPrefix(subscriptionId));
}

export async function loadPlanReminder(
  subscriptionId: string
): Promise<ReminderTime | 'permission-off' | null> {
  const time = (await readSettings())[subscriptionId];
  if (!time) return null;
  if (isGranted(await Notifications.getPermissionsAsync())) return time;
  await removePlanReminder(subscriptionId);
  return 'permission-off';
}

export async function syncPlanReminder(run: ReminderRun, now: Date = new Date()): Promise<void> {
  const time = (await readSettings())[run.subscriptionId];
  if (!time) return;
  if (run.status !== 'active') {
    await removePlanReminder(run.subscriptionId);
    return;
  }
  await schedule(run, time, now);
}

export async function clearPlanReminders(): Promise<void> {
  await AsyncStorage.removeItem(SETTINGS_KEY);
  await cancelScheduled(IDENTIFIER_PREFIX);
}

export async function refreshPlanReminders({
  store = apiPlanProgressStore,
  now = new Date(),
}: Context = {}): Promise<void> {
  const ids = Object.keys(await readSettings());
  if (ids.length === 0) {
    await cancelScheduled(IDENTIFIER_PREFIX);
    return;
  }
  const today = localToday(now);
  try {
    const list = await store.list(today);
    const active = new Set(list.active.map((run) => run.subscriptionId));
    for (const id of ids) {
      if (active.has(id)) await syncPlanReminder(await store.get(id, today), now);
      else await removePlanReminder(id);
    }
  } catch (error) {
    if (toPlanStoreError(error).code === 'unauthorized') await clearPlanReminders();
  }
}

export function planReminderData(data: unknown): PlanReminderData | null {
  if (!data || typeof data !== 'object') return null;
  const { subscriptionId, slug } = data as Record<string, unknown>;
  if (typeof subscriptionId !== 'string' || subscriptionId.length === 0) return null;
  return { subscriptionId, slug: typeof slug === 'string' ? slug : undefined };
}

export async function routeForPlanReminder(
  { subscriptionId, slug }: PlanReminderData,
  { store = apiPlanProgressStore, now = new Date() }: Context = {}
): Promise<string> {
  if (slug) trackReadingPlanReminderOpened({ slug });
  const route = `/plans/run/${encodeURIComponent(subscriptionId)}`;
  try {
    await syncPlanReminder(await store.get(subscriptionId, localToday(now)), now);
    return route;
  } catch (error) {
    const code = toPlanStoreError(error).code;
    if (code === 'run_stopped') {
      await removePlanReminder(subscriptionId);
      return '/plans?notice=no-longer-followed';
    }
    if (code === 'unauthorized') {
      await clearPlanReminders();
      return '/plans';
    }
    return route;
  }
}
