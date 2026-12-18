/**
 * What three of the badges count: chapters read to the end, Bible chapters listened to the end,
 * and Greek and Hebrew words looked up.
 *
 * The account keeps them on the server. This phone keeps, per account, what the server last
 * returned and what it has not confirmed yet, and shows both together, so a count shows at once
 * and survives being offline. What is done while signed out is kept apart and given once to the
 * next account that signs in on this phone. Each thing is counted once, however often it is done
 * again, on any device.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { authenticatedFetch } from '@/lib/api/authenticated-fetch';
import { resolveApiBaseUrl } from '@/lib/api/base-url';
import { bookIdForUsfm } from '@/lib/bible-brain/usfm-books';

export const BADGE_ACTIVITY_KEY = 'BADGE_ACTIVITY_V1';
export const BADGE_GUEST_KEY = 'BADGE_ACTIVITY_GUEST_V1';
export const BADGE_SERVER_KEY = 'BADGE_ACTIVITY_SERVER_V1';

/** Chapters in the Bible (66 books), the goal of the Whole Bible badge */
export const BIBLE_CHAPTERS = 1189;

const WORDS_PER_SEND = 1000;

export type BadgeActivity = {
  /** `bookId:chapter` of every chapter read to its end */
  chaptersRead: string[];
  /** `bookId:chapter` of every Bible chapter listened to its end (`BOOK:chapter` while unsent) */
  chaptersHeard: string[];
  /** Strong's number of every word whose definition was opened */
  wordsLookedUp: string[];
};

type Kind = keyof BadgeActivity;
type Chapter = { book_id: number; chapter_number: number };

const KINDS: Kind[] = ['chaptersRead', 'chaptersHeard', 'wordsLookedUp'];
const EMPTY: BadgeActivity = { chaptersRead: [], chaptersHeard: [], wordsLookedUp: [] };

let owner: string | null = null;
const deleted = new Set<string>();
let state: BadgeActivity = EMPTY;
let server: BadgeActivity = EMPTY;
let shown: BadgeActivity = EMPTY;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

const keyOf = (userId: string | null) =>
  userId ? `${BADGE_ACTIVITY_KEY}:${userId}` : BADGE_GUEST_KEY;
const serverKeyOf = (userId: string) => `${BADGE_SERVER_KEY}:${userId}`;

function canonical(kind: Kind, id: string): string | null {
  if (kind === 'chaptersRead') return id;
  if (kind === 'chaptersHeard') {
    const [book, chapter] = id.split(':');
    if (/^\d+$/.test(book)) return id;
    const bookId = bookIdForUsfm(book);
    return bookId ? `${bookId}:${chapter}` : null;
  }
  const match = id.trim().toUpperCase().match(/^([GH])(\d+)$/);
  if (!match) return id;
  return `${match[1]}${String(Number.parseInt(match[2], 10)).padStart(4, '0')}`;
}

function union(pending: BadgeActivity, confirmed: BadgeActivity): BadgeActivity {
  const join = (kind: Kind) => {
    const ids = new Set(confirmed[kind]);
    for (const id of pending[kind]) {
      const key = canonical(kind, id);
      if (key) ids.add(key);
    }
    return [...ids];
  };
  return {
    chaptersRead: join('chaptersRead'),
    chaptersHeard: join('chaptersHeard'),
    wordsLookedUp: join('wordsLookedUp'),
  };
}

const notify = () => {
  shown = union(state, server);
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

const without = (activity: BadgeActivity, sent: BadgeActivity): BadgeActivity => ({
  chaptersRead: activity.chaptersRead.filter((id) => !sent.chaptersRead.includes(id)),
  chaptersHeard: activity.chaptersHeard.filter((id) => !sent.chaptersHeard.includes(id)),
  wordsLookedUp: activity.wordsLookedUp.filter((id) => !sent.wordsLookedUp.includes(id)),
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
  const reading: Promise<void> = inTurn(async () => ({
    pending: await readFor(userId),
    confirmed: userId ? read(await AsyncStorage.getItem(serverKeyOf(userId))) : EMPTY,
  }))
    .then(({ pending, confirmed }) => {
      if (loading !== reading || (pending === EMPTY && confirmed === EMPTY)) return;
      state = pending;
      server = confirmed;
      notify();
    })
    // A badge count is never worth an error on screen: start from nothing instead
    .catch(() => {});
  loading = reading;
  return reading;
}

async function add(kind: Kind, id: string): Promise<void> {
  const reading = load();
  await reading;
  if (loading !== reading || (owner && deleted.has(owner)) || state[kind].includes(id)) return;
  state = { ...state, [kind]: [...state[kind], id] };
  notify();
  const userId = owner;
  await inTurn(() => AsyncStorage.setItem(keyOf(userId), JSON.stringify(state))).catch(() => {});
  if (userId) void syncBadgeActivity();
}

export const recordChapterRead = (bookId: number, chapter: number) =>
  add('chaptersRead', `${bookId}:${chapter}`);

export const recordChapterHeard = (book: string, chapter: number) =>
  add('chaptersHeard', `${book}:${chapter}`);

export const recordWordLookup = (strongs: string) => add('wordsLookedUp', strongs);

const toChapter = (id: string): Chapter => {
  const [book_id, chapter_number] = id.split(':').map(Number);
  return { book_id, chapter_number };
};

function sends(pending: BadgeActivity) {
  const heard = pending.chaptersHeard.flatMap((id) => {
    const key = canonical('chaptersHeard', id);
    return key ? [{ id, chapter: toChapter(key) }] : [];
  });
  const unmapped = pending.chaptersHeard.filter((id) => !canonical('chaptersHeard', id));
  const batches: { body: object; sent: BadgeActivity }[] = [];
  for (let start = 0; start === 0 || start < pending.wordsLookedUp.length; start += WORDS_PER_SEND) {
    const words = pending.wordsLookedUp.slice(start, start + WORDS_PER_SEND);
    const first = start === 0;
    batches.push({
      body: {
        chapters_read: first ? pending.chaptersRead.map(toChapter) : [],
        chapters_heard: first ? heard.map((item) => item.chapter) : [],
        words_looked_up: words,
      },
      sent: {
        chaptersRead: first ? pending.chaptersRead : [],
        chaptersHeard: first ? [...heard.map((item) => item.id), ...unmapped] : [],
        wordsLookedUp: words,
      },
    });
  }
  return batches;
}

async function forget(userId: string, sent: BadgeActivity) {
  await inTurn(async () => {
    const remaining = without(read(await AsyncStorage.getItem(keyOf(userId))), sent);
    await AsyncStorage.setItem(keyOf(userId), JSON.stringify(remaining));
    if (owner === userId) {
      state = without(state, sent);
      notify();
    }
  });
}

async function refresh(userId: string) {
  const response = await authenticatedFetch(`${resolveApiBaseUrl()}/user/badge-activity`);
  if (!response.ok || owner !== userId) return;
  const body = (await response.json()) as {
    chapters_read: Chapter[];
    chapters_heard: Chapter[];
    words_looked_up: string[];
  };
  const confirmed: BadgeActivity = {
    chaptersRead: body.chapters_read.map((c) => `${c.book_id}:${c.chapter_number}`),
    chaptersHeard: body.chapters_heard.map((c) => `${c.book_id}:${c.chapter_number}`),
    wordsLookedUp: body.words_looked_up,
  };
  await inTurn(async () => {
    if (owner !== userId || deleted.has(userId)) return;
    await AsyncStorage.setItem(serverKeyOf(userId), JSON.stringify(confirmed));
    server = confirmed;
    notify();
  });
}

let syncing: Promise<void> | null = null;
let again = false;

async function syncOnce(userId: string) {
  const pending = read(await AsyncStorage.getItem(keyOf(userId)));
  if (!isEmpty(pending)) {
    for (const batch of sends(pending)) {
      if (owner !== userId) return;
      const response = await authenticatedFetch(`${resolveApiBaseUrl()}/user/badge-activity`, {
        method: 'POST',
        body: JSON.stringify(batch.body),
      });
      if (!response.ok) return;
      await forget(userId, batch.sent);
    }
  }
  if (owner === userId) await refresh(userId);
}

/** Send what this account has not sent yet, then read the account's counts back */
export async function syncBadgeActivity(): Promise<void> {
  if (syncing) {
    again = true;
    return syncing;
  }
  syncing = (async () => {
    do {
      again = false;
      const userId = owner;
      if (!userId || deleted.has(userId)) break;
      await load();
      await syncOnce(userId).catch(() => {});
    } while (again);
  })().finally(() => {
    syncing = null;
  });
  return syncing;
}

/** Show and count for this account from now on, or for the signed-out bucket */
export function setBadgeActivityOwner(userId: string | null) {
  if (userId === owner) return;
  const previous = owner;
  owner = userId;
  state = EMPTY;
  server = EMPTY;
  loading = null;
  notify();
  if (previous) void inTurn(() => AsyncStorage.removeItem(serverKeyOf(previous))).catch(() => {});
  if (userId || listeners.size > 0) void load();
  if (userId) void syncBadgeActivity();
}

/** Delete an account's counts from the phone, when the account itself is deleted */
export async function deleteBadgeActivity(userId: string): Promise<void> {
  deleted.add(userId);
  if (userId === owner) {
    state = EMPTY;
    server = EMPTY;
    notify();
  }
  await inTurn(() => AsyncStorage.multiRemove([keyOf(userId), serverKeyOf(userId)])).catch(
    () => {}
  );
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
    () => shown,
    () => EMPTY
  );

/** Tests only: forget what was loaded, so the next read comes from storage again */
export function resetBadgeActivity() {
  owner = null;
  deleted.clear();
  storage = Promise.resolve();
  state = EMPTY;
  server = EMPTY;
  shown = EMPTY;
  loading = null;
  syncing = null;
  again = false;
}
