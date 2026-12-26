import type { Person } from './person';

/** Anything but `published` is seen by its writer only */
export type CommentStatus = 'published' | 'waiting' | 'notSent' | 'refused' | 'removed';

export type Comment = {
  id: string;
  person: Person;
  text: string;
  sentAt: string;
  status: CommentStatus;
};

const onSameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

/** The time of a comment, with its date unless it is from today */
export function commentTime(sentAt: string, language: string, now: Date = new Date()): string {
  const at = new Date(sentAt);
  const time = at.toLocaleTimeString(language, { hour: 'numeric', minute: '2-digit' });
  if (onSameDay(at, now)) return time;
  const date = at.toLocaleDateString(language, {
    month: 'short',
    day: 'numeric',
    ...(at.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  });
  return `${date}, ${time}`;
}
