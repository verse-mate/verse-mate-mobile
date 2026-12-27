/** A plan read together: who is in it, what each one has finished, and when it starts */

import type { TFunction } from 'i18next';
import { addDays, formatPlanDate } from '@/components/reading-plans/format';
import { firstNameOf, fullNameOf, type Person, toPerson } from '@/lib/comments/person';
import type { GetPlanGroupsByGroupIdResponse } from '@/src/api/generated/types.gen';

export type Member = Person & { host: boolean; finishedDays: number[] };

export type PlanGroup = {
  id: string;
  slug: string;
  startDate: string;
  people: Member[];
  /** Only the host has it, while there is room and until the plan's last date */
  inviteCode: string | null;
  /** How many comments the reader can see on each day that has one; null without comments */
  comments: Map<number, number> | null;
};

export const toPlanGroup = (group: GetPlanGroupsByGroupIdResponse): PlanGroup => ({
  id: group.id,
  slug: group.slug,
  startDate: group.start_date,
  people: group.people.map((person) => ({
    ...toPerson(person),
    host: person.host,
    finishedDays: person.finished_days.map(Number),
  })),
  inviteCode: group.invite_code,
  comments:
    group.comments &&
    new Map(group.comments.map((day) => [Number(day.day_number), Number(day.count)])),
});

export const hasRead = (person: Member, day: number) => person.finishedDays.includes(day);

export const daysFinished = (person: Member, t: TFunction) =>
  t('reading_plans.friends.daysFinished', { count: person.finishedDays.length });

/** The row of pictures as one sentence for a screen reader */
export const whoHasRead = (people: Member[], day: number, t: TFunction) =>
  t('reading_plans.friends.peopleInPlan', {
    people: people
      .map((person) =>
        t(`reading_plans.friends.${hasRead(person, day) ? 'hasRead' : 'hasNotRead'}`, {
          name: firstNameOf(person, t),
        })
      )
      .join(' '),
  });

/** What a list says about a person: You, Host and the days they finished */
export const factsAbout = (person: Member, t: TFunction) => [
  ...(person.you ? [t('reading_plans.friends.you')] : []),
  ...(person.host ? [t('reading_plans.friends.host')] : []),
  daysFinished(person, t),
];

export const describePerson = (person: Member, t: TFunction) =>
  [fullNameOf(person, t), ...factsAbout(person, t)].join('. ');

/** When a plan that has not begun starts */
export const startsLabel = (start: string, today: string, language: string, t: TFunction) =>
  start === addDays(today, 1)
    ? t('reading_plans.friends.startsTomorrow')
    : t('reading_plans.friends.startsOn', {
        date: formatPlanDate(start, language, { month: 'long', day: 'numeric' }),
      });
