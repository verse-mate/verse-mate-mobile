import type { Comment, Person } from './api';

export const copy = {
  talkTitle: 'Talk It Over',
  finished: 'Finished',
  notYet: 'Not yet',
  writeComment: 'Write a comment',
  audience: 'Everyone in this plan can read it, now and later.',
  seeComments: (count: number) => (count === 1 ? 'See 1 comment' : `See all ${count} comments`),
  comments: (count: number) => (count === 1 ? '1 comment' : `${count} comments`),
  commentOptions: (name: string) => `Options for ${name}'s comment`,
};

export const hasRead = (person: Person, day: number) => person.finished_days.includes(day);

export const peopleLabel = (people: Person[], day: number) =>
  `People in this plan. ${people
    .map(
      (p) =>
        `${p.first_name} ${hasRead(p, day) ? 'has read this day' : 'has not read this day yet'}`
    )
    .join('. ')}.`;

export const timeOf = (comment: Comment) =>
  new Date(comment.created_at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
