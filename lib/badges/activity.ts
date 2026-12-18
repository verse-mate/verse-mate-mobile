/**
 * What three of the badges count: chapters read to the end, Bible chapters listened to the end,
 * and Greek and Hebrew words looked up.
 *
 * The server does not record any of this yet, so it is kept on the phone: it is not shared with
 * the account's other devices and is lost when the app is removed. When the server starts
 * recording it, these three badges should read it from there like the plan badges do, and this
 * file can go. Each thing is counted once, however often it is done again.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

export const BADGE_ACTIVITY_KEY = 'BADGE_ACTIVITY_V1';

/** Chapters in the Bible (66 books), the goal of the Whole Bible badge */
export const BIBLE_CHAPTERS = 1189;

export type BadgeActivity = {
  /** `bookId:chapter` of every chapter read to its end */
  chaptersRead: string[];
  /** `BOOK:chapter` of every Bible chapter listened to its end */
  chaptersHeard: string[];
  /** Strong's number of every word whose definition was opened */
  wordsLookedUp: string[];
};

const EMPTY: BadgeActivity = { chaptersRead: [], chaptersHeard: [], wordsLookedUp: [] };

let state: BadgeActivity = EMPTY;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

const list = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];

function load(): Promise<void> {
  if (loading) return loading;
  const reading: Promise<void> = AsyncStorage.getItem(BADGE_ACTIVITY_KEY)
    .then((stored) => {
      if (!stored || loading !== reading) return;
      const saved = JSON.parse(stored) as Partial<BadgeActivity>;
      state = {
        chaptersRead: list(saved.chaptersRead),
        chaptersHeard: list(saved.chaptersHeard),
        wordsLookedUp: list(saved.wordsLookedUp),
      };
      for (const listener of listeners) listener();
    })
    // A badge count is never worth an error on screen: start from nothing instead
    .catch(() => {});
  loading = reading;
  return reading;
}

async function add(kind: keyof BadgeActivity, id: string): Promise<void> {
  const reading = load();
  await reading;
  if (loading !== reading || state[kind].includes(id)) return;
  state = { ...state, [kind]: [...state[kind], id] };
  for (const listener of listeners) listener();
  await AsyncStorage.setItem(BADGE_ACTIVITY_KEY, JSON.stringify(state)).catch(() => {});
}

export const recordChapterRead = (bookId: number, chapter: number) =>
  add('chaptersRead', `${bookId}:${chapter}`);

export const recordChapterHeard = (book: string, chapter: number) =>
  add('chaptersHeard', `${book}:${chapter}`);

export const recordWordLookup = (strongs: string) => add('wordsLookedUp', strongs);

/** Forget this phone's counts, so the next account to sign in starts from nothing */
export async function clearBadgeActivity(): Promise<void> {
  loading = Promise.resolve();
  state = EMPTY;
  for (const listener of listeners) listener();
  await AsyncStorage.removeItem(BADGE_ACTIVITY_KEY).catch(() => {});
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  void load();
  return () => {
    listeners.delete(listener);
  };
};

/** The counts so far; empty until they have been read from the phone */
export const useBadgeActivity = (): BadgeActivity =>
  useSyncExternalStore(
    subscribe,
    () => state,
    () => EMPTY
  );

/** Tests only: forget what was loaded, so the next read comes from storage again */
export function resetBadgeActivity() {
  state = EMPTY;
  loading = null;
}
