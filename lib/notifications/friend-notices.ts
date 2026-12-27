/** The notice that a friend joined, read or wrote in a shared plan, and where a tap on it goes */

import { planReminderData, planReminderFallbackRoute, routeForRun } from './plan-reminders';

type FriendNotice = { type: 'friends_activity'; subscriptionId?: unknown; dayNumber?: unknown };

export const isFriendNotice = (data: unknown): data is FriendNotice =>
  !!data && typeof data === 'object' && 'type' in data && data.type === 'friends_activity';

/** The reader's own plan, on the day it is about: also once finished, or read alone since */
export async function friendNoticeRoute(notice: FriendNotice): Promise<string> {
  const run = planReminderData(notice);
  if (!run) return '/plans';
  const { subscriptionId } = run;
  const day = Number.isInteger(notice.dayNumber) ? `?day=${notice.dayNumber}` : '';
  const route = `${planReminderFallbackRoute(subscriptionId)}${day}`;
  return routeForRun(subscriptionId, route, {}, '/plans?notice=not-followed').catch(() => route);
}
