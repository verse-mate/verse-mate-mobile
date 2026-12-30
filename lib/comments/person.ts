import type { TFunction } from 'i18next';

export type Person = {
  id: string;
  firstName: string | null;
  fullName: string | null;
  picture: string | null;
  /** The team hid this person's name and picture. They still see their own */
  hidden: boolean;
  you: boolean;
};

type ServerPerson = {
  id: string;
  first_name: string | null;
  full_name: string | null;
  picture: string | null;
  hidden: boolean;
};

export const toPerson = (person: ServerPerson & { you?: boolean }): Person => ({
  id: person.id,
  firstName: person.first_name,
  fullName: person.full_name,
  picture: person.picture,
  hidden: person.hidden,
  you: person.you ?? false,
});

export const isHidden = (person: Person) => person.hidden && !person.you;

const shown = (name: string | null, person: Person, t: TFunction) =>
  isHidden(person) || !name ? t('comments.hiddenName') : name;

export const firstNameOf = (person: Person, t: TFunction) => shown(person.firstName, person, t);
export const fullNameOf = (person: Person, t: TFunction) => shown(person.fullName, person, t);

export function initialsOf({ fullName }: Person): string {
  const words = (fullName ?? '').split(' ').filter(Boolean);
  const ends = words.length > 1 ? [words[0], words[words.length - 1]] : words;
  return ends.map((word) => [...word][0]).join('').toUpperCase();
}
