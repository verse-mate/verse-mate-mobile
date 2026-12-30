import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { trackReadingPlanReminderOpened } from '@/lib/analytics/reading-plan-events';
import { ensurePlanReminderChannel, isGranted } from '@/lib/notifications/notification-permission';
import { isRunGone, toPlanStoreError } from '@/lib/reading-plans/errors';
import {
  apiPlanProgressStore,
  localToday,
  type PlanProgressStore,
} from '@/lib/reading-plans/progress-store';
import type { Run } from '@/lib/reading-plans/types';

export const PLAN_REMINDER_LIMIT = 8;
export const PLAN_REMINDER_DAYS = 7;
export const PLAN_REMINDER_CHANNEL = 'plan-reminders';

export const PLAN_REMINDER_TAP_TIMEOUT_MS = 8000;

const IDENTIFIER_PREFIX = 'plan-reminder:';
const SETTINGS_KEY = 'plan-reminders:settings';

let queue: Promise<unknown> = Promise.resolve();

function inTurn<T>(task: () => Promise<T>): Promise<T> {
  const turn = queue.then(task, task);
  queue = turn.catch(() => {});
  return turn;
}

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

async function dismissPresented(prefix: string): Promise<void> {
  const presented = await Notifications.getPresentedNotificationsAsync();
  await Promise.all(
    presented
      .filter(({ request }) => request.identifier.startsWith(prefix))
      .map(({ request }) => Notifications.dismissNotificationAsync(request.identifier))
  );
}

export function nextQuarterHour(now: Date): ReminderTime {
  const minutes = Math.ceil((now.getHours() * 60 + now.getMinutes()) / 15) * 15;
  return { hour: Math.floor(minutes / 60) % 24, minute: minutes % 60 };
}

/** Seven days from now, or the first seven of a plan that has not started */
export function reminderWindow(run: ReminderRun, time: ReminderTime, now: Date) {
  if (run.status !== 'active') return [];
  const justBeforeDay1 = new Date(`${run.days[0]?.date}T00:00:00`);
  justBeforeDay1.setMilliseconds(-1);
  const from = justBeforeDay1 > now ? justBeforeDay1 : now;
  const end = new Date(from);
  end.setDate(end.getDate() + PLAN_REMINDER_DAYS);
  const days = new Map(run.days.map((day) => [day.date, day]));
  const reminders = [];
  for (let offset = 0; offset <= PLAN_REMINDER_DAYS; offset++) {
    const date = new Date(
      from.getFullYear(),
      from.getMonth(),
      from.getDate() + offset,
      time.hour,
      time.minute
    );
    if (date <= from || date > end) continue;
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

async function hasRoomFor(subscriptionId: string): Promise<boolean> {
  const settings = await readSettings();
  const others = Object.keys(settings).filter((id) => id !== subscriptionId);
  return others.length < PLAN_REMINDER_LIMIT;
}

async function remove(subscriptionId: string): Promise<void> {
  const { [subscriptionId]: removed, ...rest } = await readSettings();
  if (!removed) return;
  await writeSettings(rest);
  await cancelScheduled(runPrefix(subscriptionId));
}

async function sync(run: ReminderRun, now: Date): Promise<void> {
  const time = (await readSettings())[run.subscriptionId];
  if (!time) return;
  if (run.status !== 'active') {
    await remove(run.subscriptionId);
    return;
  }
  await schedule(run, time, now);
}

async function clear(): Promise<void> {
  await AsyncStorage.removeItem(SETTINGS_KEY);
  await cancelScheduled(IDENTIFIER_PREFIX);
  await dismissPresented(IDENTIFIER_PREFIX);
}

export function canAddPlanReminder(subscriptionId: string): Promise<boolean> {
  return inTurn(() => hasRoomFor(subscriptionId));
}

export function setPlanReminder(
  run: ReminderRun,
  time: ReminderTime,
  now: Date = new Date()
): Promise<SetReminderResult> {
  return inTurn(async () => {
    if (!(await hasRoomFor(run.subscriptionId))) return 'limit';
    const settings = await readSettings();
    await writeSettings({ ...settings, [run.subscriptionId]: time });
    try {
      await schedule(run, time, now);
    } catch (error) {
      await writeSettings(settings);
      const previous = settings[run.subscriptionId];
      if (previous) await schedule(run, previous, now).catch(() => {});
      else await cancelScheduled(runPrefix(run.subscriptionId));
      throw error;
    }
    return 'on';
  });
}

export function removePlanReminder(subscriptionId: string): Promise<void> {
  return inTurn(() => remove(subscriptionId));
}

export function loadPlanReminder(
  subscriptionId: string
): Promise<ReminderTime | 'permission-off' | null> {
  return inTurn(async () => {
    const time = (await readSettings())[subscriptionId];
    if (!time) return null;
    if (isGranted(await Notifications.getPermissionsAsync())) return time;
    await remove(subscriptionId);
    return 'permission-off';
  });
}

export function syncPlanReminder(run: ReminderRun, now: Date = new Date()): Promise<void> {
  return inTurn(() => sync(run, now));
}

export function clearPlanReminders(): Promise<void> {
  return inTurn(clear);
}

export function refreshPlanReminders({
  store = apiPlanProgressStore,
  now = new Date(),
}: Context = {}): Promise<void> {
  return inTurn(async () => {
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
        if (active.has(id)) await sync(await store.get(id, today), now);
        else await remove(id);
      }
    } catch (error) {
      if (toPlanStoreError(error).code === 'unauthorized') await clear();
    }
  });
}

export function planReminderData(data: unknown): PlanReminderData | null {
  if (!data || typeof data !== 'object') return null;
  const { subscriptionId, slug } = data as Record<string, unknown>;
  if (typeof subscriptionId !== 'string' || subscriptionId.length === 0) return null;
  return { subscriptionId, slug: typeof slug === 'string' ? slug : undefined };
}

const TIMED_OUT = Symbol('timed out');

function withinTapLimit<T>(answer: Promise<T>): Promise<T | typeof TIMED_OUT> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<typeof TIMED_OUT>((resolve) => {
    timer = setTimeout(() => resolve(TIMED_OUT), PLAN_REMINDER_TAP_TIMEOUT_MS);
  });
  return Promise.race([answer, limit]).finally(() => clearTimeout(timer));
}

export const planReminderFallbackRoute = (subscriptionId: string) =>
  `/plans/run/${encodeURIComponent(subscriptionId)}`;

export function routeForPlanReminder(
  { subscriptionId, slug }: PlanReminderData,
  context?: Context
): Promise<string> {
  if (slug) trackReadingPlanReminderOpened({ slug });
  return routeForRun(subscriptionId, planReminderFallbackRoute(subscriptionId), context);
}

/** `route` while this account still has the plan, and otherwise where the reader learns it does not */
export async function routeForRun(
  subscriptionId: string,
  route: string,
  { store = apiPlanProgressStore, now = new Date() }: Context = {},
  gone = '/plans?notice=no-longer-followed'
): Promise<string> {
  try {
    const run = await withinTapLimit(store.get(subscriptionId, localToday(now)));
    if (run === TIMED_OUT) return route;
    await syncPlanReminder(run, now);
    return route;
  } catch (error) {
    if (isRunGone(error)) {
      await removePlanReminder(subscriptionId);
      return gone;
    }
    if (toPlanStoreError(error).code === 'unauthorized') {
      await clearPlanReminders();
      return '/plans?tab=my';
    }
    return route;
  }
}
