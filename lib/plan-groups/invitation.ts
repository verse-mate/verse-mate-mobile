/** The invitation to a shared plan: its link and the message a host sends with it */

import type { TFunction } from 'i18next';
import { formatPlanDate } from '@/components/reading-plans/format';
import type { GetPlanGroupsInvitationsByCodeResponse } from '@/src/api/generated/types.gen';
import { webOrigin } from '@/utils/own-links';
import { invitationPath } from './invitation-link';

export const PEOPLE_LIMIT = 5;

/** What an invitation tells before anyone joins */
export type Invitation = {
  /** Null when the team hid the name */
  host: string | null;
  slug: string;
  plan: string;
  durationDays: number;
  startDate: string;
  people: number;
  full: boolean;
};

export const toInvitation = (answer: GetPlanGroupsInvitationsByCodeResponse): Invitation => ({
  host: answer.host_first_name,
  slug: answer.plan.slug,
  plan: answer.plan.title,
  durationDays: Number(answer.plan.duration_days),
  startDate: answer.start_date,
  people: Number(answer.people),
  full: answer.state === 'full',
});

export const invitationUrl = (code: string) => `${webOrigin()}${invitationPath(code)}`;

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
