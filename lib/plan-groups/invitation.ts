/** The invitation to a shared plan: its link and the message a host sends with it */

import type { TFunction } from 'i18next';
import { formatPlanDate } from '@/components/reading-plans/format';
import { webOrigin } from '@/utils/own-links';

export const PEOPLE_LIMIT = 5;

export const invitationUrl = (code: string) => `${webOrigin()}/join/${code}`;

export function invitationMessage(
  plan: { title: string; durationDays: number; startDate: string; code: string },
  today: string,
  language: string,
  t: TFunction
): string {
  const words = t(`invitation.message.${plan.startDate < today ? 'started' : 'starting'}`, {
    plan: plan.title,
    days: plan.durationDays,
    date: formatPlanDate(plan.startDate, language, { month: 'long', day: 'numeric' }),
  });
  return `${words}\n${invitationUrl(plan.code)}`;
}
