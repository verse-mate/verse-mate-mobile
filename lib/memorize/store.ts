/**
 * The Memorize list on this phone: one per account, and one for signed out.
 *
 * The list lives in memory for the account signed in now and is written to AsyncStorage after
 * every change. A signed-in account's list is also kept on the server (./sync.ts): each change
 * that the server keeps is marked here until the server has it, so practice works offline. The
 * verse text and a step left partway stay on the phone. A list made while signed out goes to the
 * first account that signs in on this phone, as badge activity does.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { METHODS, type MemorizeItem, sameVerses, type VerseRef } from './progress';

export const MEMORIZE_KEY = 'MEMORIZE_V1';
export const MEMORIZE_PENDING_KEY = 'MEMORIZE_PENDING_V1';
export const GUEST = 'guest';

export type RemovedVerse = VerseRef & { id: string; at: string; createdAt: string };

/**
 * What an account changed here and the server doesn't have yet: verse ids, and removed verses.
 * `refused` are verses the server would not take (a full list): they stay on this phone and are
 * sent again only once they change.
 */
export interface Pending {
  changed: string[];
  removed: RemovedVerse[];
  refused: string[];
}

const NOTHING_PENDING: Pending = { changed: [], removed: [], refused: [] };
const listKey = (owner: string) => `${MEMORIZE_KEY}:${owner}`;
const pendingKey = (owner: string) => `${MEMORIZE_PENDING_KEY}:${owner}`;

/** Whose list this is: '' until the app has said (signed in or not), then an account id or GUEST. */
let owner = '';
/** False while the owner's list is being read: a change made then waits for it. */
let loaded = false;
let items: MemorizeItem[] = [];
let pending: Pending = NOTHING_PENDING;
/** Bumped when the owner changes, so a late read for the previous one is dropped. */
let generation = 0;
let loading: Promise<void> = Promise.resolve();
let writing: Promise<void> = Promise.resolve();
const listeners = new Set<() => void>();
/** Ids the server merged into another (the same passage added on two devices): old id → new. */
const renames = new Map<string, string>();

function isItem(value: unknown): value is MemorizeItem {
  const item = value as MemorizeItem | null;
  return (
    !!item &&
    typeof item.id === 'string' &&
    typeof item.text === 'string' &&
    typeof item.step === 'number' &&
    typeof item.updatedAt === 'string' &&
    !!item.right &&
    !!item.misses &&
    !!item.drafts &&
    METHODS.every((m) => typeof item.right[m] === 'number' && typeof item.misses[m] === 'number')
  );
}

function parseItems(raw: string | null | undefined): MemorizeItem[] {
  try {
    const value: unknown = JSON.parse(raw ?? '[]');
    return Array.isArray(value) ? value.filter(isItem) : [];
  } catch {
    return [];
  }
}

function parsePending(raw: string | null | undefined): Pending {
  try {
    const value = JSON.parse(raw ?? 'null') as Partial<Pending> | null;
    const ids = (list: unknown) =>
      Array.isArray(list) ? list.filter((id): id is string => typeof id === 'string') : [];
    return {
      changed: ids(value?.changed),
      removed: Array.isArray(value?.removed) ? value.removed : [],
      refused: ids(value?.refused),
    };
  } catch {
    return NOTHING_PENDING;
  }
}

function notify() {
  for (const listener of listeners) listener();
}

function persist() {
  const who = owner;
  if (!who) return;
  const list = JSON.stringify(items);
  const marks = JSON.stringify(pending);
  writing = writing
    .then(() =>
      AsyncStorage.multiSet([
        [listKey(who), list],
        [pendingKey(who), marks],
      ])
    )
    .catch((error) => console.warn('[Memorize] could not save the list:', error));
}

/** The part of a verse the server keeps: a change to the text or a step left partway is not sent. */
export const synced = (item: MemorizeItem) =>
  JSON.stringify([
    item.version,
    item.bookId,
    item.chapter,
    item.verseStart,
    item.verseEnd,
    item.main ?? null,
    item.step,
    item.right,
    item.misses,
    item.memorizedAt,
    item.refreshStage,
    item.nextRefresh,
  ]);

/** The account the list belongs to now (null: signed out). Loads that account's list. */
export function setMemorizeOwner(userId: string | null): Promise<void> {
  const next = userId ?? GUEST;
  if (next === owner) return loading;
  generation += 1;
  const mine = generation;
  owner = next;
  loaded = false;
  items = [];
  pending = NOTHING_PENDING;
  renames.clear();
  notify();
  loading = (async () => {
    // A save still on its way (a verse added just before signing in) lands before the read
    await writing;
    const [[, list], [, marks], [, guest]] = await AsyncStorage.multiGet([
      listKey(next),
      pendingKey(next),
      listKey(GUEST),
    ]);
    if (mine !== generation) return;
    items = parseItems(list);
    pending = parsePending(marks);
    loaded = true;
    const guestItems = next === GUEST ? [] : parseItems(guest);
    if (guestItems.length > 0) {
      // The list made signed out joins the first account that signs in here.
      changeItems((current) => [
        ...guestItems.filter((g) => !current.some((item) => sameVerses(item, g))),
        ...current,
      ]);
      await AsyncStorage.removeItem(listKey(GUEST));
    }
    notify();
  })().catch((error) => {
    console.warn('[Memorize] could not read the list:', error);
    if (mine !== generation) return;
    loaded = true;
    notify();
  });
  return loading;
}

export const memorizeOwner = () => (owner === GUEST || owner === '' ? null : owner);
/** Resolves once every change so far is saved on the phone. */
export const memorizeSaved = () => writing;
/** True once the current owner's list has been read. */
export const memorizeLoaded = () => loaded;
/** Resolves once the current owner's list has been read. */
export const memorizeReady = () => loading;
export const readItems = () => items;
export const readPending = () => pending;

export function writePending(next: Pending) {
  pending = next;
  persist();
}

/** Replaces the list as it is, marking nothing for sending (the server's own answer). */
export function writeItems(next: MemorizeItem[]) {
  items = next;
  persist();
  notify();
}

/** Changes the list, and marks for sending what the server keeps. */
export function changeItems(change: (list: MemorizeItem[]) => MemorizeItem[]) {
  if (owner && !loaded) {
    // The list on the phone is still being read: change it once it is here, not an empty one.
    void loading.then(() => changeItems(change));
    return;
  }
  const before = items;
  const after = change(before);
  items = after;
  if (owner && owner !== GUEST) {
    const was = new Map(before.map((item) => [item.id, item]));
    const kept = new Set(after.map((item) => item.id));
    const changed = new Set(pending.changed);
    for (const item of after) {
      const old = was.get(item.id);
      if (!old || synced(old) !== synced(item)) changed.add(item.id);
    }
    const removed = [...pending.removed];
    const now = new Date().toISOString();
    for (const old of before) {
      if (kept.has(old.id)) continue;
      changed.delete(old.id);
      removed.push({
        id: old.id,
        version: old.version,
        bookId: old.bookId,
        book: old.book,
        chapter: old.chapter,
        verseStart: old.verseStart,
        verseEnd: old.verseEnd,
        createdAt: old.createdAt,
        at: now,
      });
    }
    pending = { ...pending, changed: [...changed], removed };
  }
  persist();
  notify();
}

/** Forgets an account's list and unsent changes on this phone (its account was deleted). */
export async function forgetMemorizeList(userId: string): Promise<void> {
  if (owner === userId) {
    items = [];
    pending = NOTHING_PENDING;
    notify();
  }
  await writing;
  await AsyncStorage.multiRemove([listKey(userId), pendingKey(userId)]);
}

export function subscribeMemorize(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useMemorizeItems(): MemorizeItem[] {
  return useSyncExternalStore(subscribeMemorize, readItems, readItems);
}

export function useMemorizeLoaded(): boolean {
  return useSyncExternalStore(subscribeMemorize, memorizeLoaded, memorizeLoaded);
}

/** Notes the server's merges, so a page open on a merged verse finds it under its new id. */
export function noteRenames(list: { from: string; to: string }[]) {
  for (const { from, to } of list) renames.set(from, to);
}

/** The id a verse has now: its own, or the one it was merged into. */
export function currentId(id: string): string {
  let at = id;
  for (let hops = 0; hops < 10 && renames.has(at); hops++) at = renames.get(at) ?? at;
  return at;
}

/** For tests: back to a signed-out, empty list. */
export function resetMemorizeStoreForTests() {
  // As the app starts: nobody's list yet
  owner = '';
  loaded = false;
  renames.clear();
  items = [];
  pending = NOTHING_PENDING;
  generation += 1;
  loading = Promise.resolve();
  writing = Promise.resolve();
  listeners.clear();
}
