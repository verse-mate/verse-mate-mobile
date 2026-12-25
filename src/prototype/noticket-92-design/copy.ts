import { addDays, formatPlanDate } from '@/components/reading-plans/format';
import type { Comment, Person } from './api';

export const CONTACT = 'info@versemate.org';
export const HIDDEN_NAME = 'VerseMate reader';
export const COMMENT_LIMIT = 1000;
export const NOTE_LIMIT = 500;
export const PEOPLE_LIMIT = 5;

type Named = Pick<Person, 'first_name' | 'full_name' | 'hidden' | 'you'>;

const seenAsHidden = (person: Named) => person.hidden && !person.you;
export const firstName = (person: Named) =>
  seenAsHidden(person) ? HIDDEN_NAME : person.first_name;
export const fullName = (person: Named) => (seenAsHidden(person) ? HIDDEN_NAME : person.full_name);

export const hasRead = (person: Person, day: number) => person.finished_days.includes(day);

export const daysFinished = (count: number) =>
  count === 1 ? '1 day finished' : `${count} days finished`;

export const commentCount = (count: number) =>
  count === 0 ? 'No comments yet' : count === 1 ? '1 comment' : `${count} comments`;

export const TODAY = '2027-01-07';

export const longDate = (date: string) =>
  formatPlanDate(date, 'en-US', { month: 'long', day: 'numeric' });
export const weekdayDate = (date: string) =>
  formatPlanDate(date, 'en-US', { weekday: 'long', month: 'long', day: 'numeric' });

export const startsLabel = (start: string, today: string) =>
  start === addDays(today, 1) ? 'Starts tomorrow' : `Starts ${longDate(start)}`;

export const peopleLabel = (people: Person[], day: number) =>
  `People in this plan. ${people
    .map(
      (p) =>
        `${firstName(p)} ${hasRead(p, day) ? 'has read this day' : 'has not read this day yet'}`
    )
    .join('. ')}.`;

export const nameList = (people: Person[]) => {
  const names = people.map((p) => (p.you ? 'You' : firstName(p)));
  return names.length < 2
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
};

const LOCALES = { en: 'en-US', de: 'de-DE' };
export type Language = keyof typeof LOCALES;

export const timeOf = (comment: Comment, today: string, language: Language = 'en') => {
  const at = new Date(comment.created_at);
  const time = at.toLocaleTimeString(LOCALES[language], { hour: 'numeric', minute: '2-digit' });
  if (comment.created_at.startsWith(today)) return time;
  const date = at.toLocaleDateString(LOCALES[language], { month: 'short', day: 'numeric' });
  return `${date}, ${time}`;
};

export const talkCopy = {
  en: {
    title: 'Talk It Over',
    day: 'Day',
    write: 'Write a comment',
    audience: 'Everyone in this plan can read it, now and later.',
    send: 'Send',
    you: 'You',
  },
  de: {
    title: 'Darüber reden',
    day: 'Tag',
    write: 'Kommentar schreiben',
    audience: 'Alle in diesem Plan können ihn lesen, jetzt und später.',
    send: 'Senden',
    you: 'Du',
  },
};
