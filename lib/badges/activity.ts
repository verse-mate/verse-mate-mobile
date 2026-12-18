/**
 * What three of the badges count: chapters read to the end, Bible chapters listened to the end,
 * and Greek and Hebrew words looked up.
 *
 * The server does not record any of this yet, so it is kept on the phone, per account: it is not
 * shared with the account's other devices and is lost when the app is removed. What is done
 * while signed out is kept apart and given once to the next account that signs in on this phone. When the server starts recording it, these three badges should read it
 * from there like the plan badges do, and this file can go. Each thing is counted once, however often it is done again.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

export const BADGE_ACTIVITY_KEY = 'BADGE_ACTIVITY_V1';
export const BADGE_GUEST_KEY = 'BADGE_ACTIVITY_GUEST_V1';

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

let owner: string | null = null;
const deleted = new Set<string>();
let state: BadgeActivity = EMPTY;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

const keyOf = (userId: string | null) =>
  userId ? `${BADGE_ACTIVITY_KEY}:${userId}` : BADGE_GUEST_KEY;

const notify = () => {
  for (const listener of listeners) listener();
};

const list = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];

function read(stored: string | null | undefined): BadgeActivity {
  if (!stored) return EMPTY;
  try {
    const saved = JSON.parse(stored) as Partial<BadgeActivity>;
    return {
      chaptersRead: list(saved.chaptersRead),
      chaptersHeard: list(saved.chaptersHeard),
      wordsLookedUp: list(saved.wordsLookedUp),
    };
  } catch {
    return EMPTY;
  }
}

const merge = (own: BadgeActivity, guest: BadgeActivity): BadgeActivity => ({
  chaptersRead: [...new Set([...own.chaptersRead, ...guest.chaptersRead])],
  chaptersHeard: [...new Set([...own.chaptersHeard, ...guest.chaptersHeard])],
  wordsLookedUp: [...new Set([...own.wordsLookedUp, ...guest.wordsLookedUp])],
});

const isEmpty = (activity: BadgeActivity) =>
  Object.values(activity).every((ids: string[]) => ids.length === 0);

let storage: Promise<unknown> = Promise.resolve();

function inTurn<T>(task: () => Promise<T>): Promise<T> {
  const run = storage.then(task);
  storage = run.catch(() => {});
  return run;
}

async function readFor(userId: string | null): Promise<BadgeActivity> {
  const key = keyOf(userId);
  if (!userId) return read(await AsyncStorage.getItem(key));
  const [[, own], [, guest]] = await AsyncStorage.multiGet([key, BADGE_GUEST_KEY]);
  const ownActivity = read(own);
  const guestActivity = read(guest);
  if (isEmpty(guestActivity)) return ownActivity;
  const merged = merge(ownActivity, guestActivity);
  try {
    await AsyncStorage.multiSet([
      [key, JSON.stringify(merged)],
      [BADGE_GUEST_KEY, JSON.stringify(EMPTY)],
    ]);
    return merged;
  } catch {
    return ownActivity;
  }
}

function load(): Promise<void> {
  if (loading) return loading;
  const userId = owner;
  const reading: Promise<void> = inTurn(() => readFor(userId))
    .then((loaded) => {
      if (loading !== reading || loaded === EMPTY) return;
      state = loaded;
      notify();
    })
    // A badge count is never worth an error on screen: start from nothing instead
    .catch(() => {});
  loading = reading;
  return reading;
}

async function add(kind: keyof BadgeActivity, id: string): Promise<void> {
  const reading = load();
  await reading;
  if (loading !== reading || (owner && deleted.has(owner)) || state[kind].includes(id)) return;
  state = { ...state, [kind]: [...state[kind], id] };
  notify();
  await AsyncStorage.setItem(keyOf(owner), JSON.stringify(state)).catch(() => {});
}

export const recordChapterRead = (bookId: number, chapter: number) =>
  add('chaptersRead', `${bookId}:${chapter}`);

export const recordChapterHeard = (book: string, chapter: number) =>
  add('chaptersHeard', `${book}:${chapter}`);

export const recordWordLookup = (strongs: string) => add('wordsLookedUp', strongs);

/** Show and count for this account from now on, or for the signed-out bucket */
export function setBadgeActivityOwner(userId: string | null) {
  if (userId === owner) return;
  owner = userId;
  state = EMPTY;
  loading = null;
  notify();
  if (userId || listeners.size > 0) void load();
}

/** Delete an account's counts from the phone, when the account itself is deleted */
export async function deleteBadgeActivity(userId: string): Promise<void> {
  deleted.add(userId);
  if (userId === owner) {
    state = EMPTY;
    notify();
  }
  await inTurn(() => AsyncStorage.removeItem(keyOf(userId))).catch(() => {});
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
  owner = null;
  deleted.clear();
  storage = Promise.resolve();
  state = EMPTY;
  loading = null;
}
