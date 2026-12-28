/**
 * Keeps a signed-in account's Memorize list in step with the server (GET /memorize and
 * POST /memorize/sync), so the app and the web show the same verses and progress. The same rules
 * as verse-mate-web's src/lib/memorize/sync.ts.
 *
 * The marked changes (./store.ts) are sent with the phone's clock; the server's answer becomes the
 * list, except verses changed again while the request was out. A verse added on another device
 * arrives without its text, which use-memorize fetches in the verse's Bible version.
 */
import { authenticatedFetch } from '@/lib/api/authenticated-fetch';
import { resolveApiBaseUrl } from '@/lib/api/base-url';
import { getBookById } from '@/constants/bible-books';
import { type MemorizeItem, sameVerses } from './progress';
import {
  memorizeOwner,
  memorizeReady,
  noteRenames,
  readItems,
  readPending,
  subscribeMemorize,
  synced,
  writeItems,
  writePending,
} from './store';

type Counts = MemorizeItem['right'];

/** One verse as the server sends and takes it. */
export interface WireVerse {
  id: string;
  version_key: string;
  book_id: number;
  chapter_number: number;
  verse_start: number;
  verse_end: number;
  /** The verses the card began with; a server from before them sends none and ignores them. */
  main_start?: number | null;
  main_end?: number | null;
  step: number;
  right: Counts;
  misses: Counts;
  memorized_at: string | null;
  refresh_stage: number;
  next_refresh: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

interface SyncAnswer {
  verses: WireVerse[];
  renamed: { from: string; to: string }[];
  rejected: { id: string; reason: string }[];
}

const PER_REQUEST = 200;
const AFTER_CHANGE_MS = 1500;
const REQUEST_TIMEOUT_MS = 20_000;

let inFlight = false;
let again = false;
let timer: ReturnType<typeof setTimeout> | null = null;

export function toWire(item: MemorizeItem): WireVerse {
  return {
    id: item.id,
    version_key: item.version,
    book_id: item.bookId,
    chapter_number: item.chapter,
    verse_start: item.verseStart,
    verse_end: item.verseEnd,
    main_start: item.main?.[0] ?? null,
    main_end: item.main?.[1] ?? null,
    step: item.step,
    right: item.right,
    misses: item.misses,
    memorized_at: item.memorizedAt,
    refresh_stage: item.refreshStage,
    next_refresh: item.nextRefresh,
    created_at: item.createdAt,
    updated_at: item.updatedAt,
    deleted_at: null,
  };
}

const samePassage = (verse: WireVerse, item: MemorizeItem) =>
  item.version === verse.version_key &&
  item.bookId === verse.book_id &&
  item.chapter === verse.chapter_number &&
  item.verseStart === verse.verse_start &&
  item.verseEnd === verse.verse_end;

/** The server's verse as the phone keeps it: its text and a step left partway stay when they still fit. */
export function fromWire(verse: WireVerse, local?: MemorizeItem): MemorizeItem {
  const fits = !!local && samePassage(verse, local);
  const main: [number, number] | undefined =
    verse.main_start != null && verse.main_end != null
      ? [verse.main_start, verse.main_end]
      : fits
        ? local.main
        : undefined;
  return {
    version: verse.version_key,
    bookId: verse.book_id,
    book: getBookById(verse.book_id)?.name ?? local?.book ?? '',
    chapter: verse.chapter_number,
    verseStart: verse.verse_start,
    verseEnd: verse.verse_end,
    id: verse.id,
    text: fits ? local.text : '',
    ...(main ? { main } : {}),
    step: verse.step,
    right: verse.right,
    misses: verse.misses,
    drafts: fits && local.step === verse.step ? local.drafts : {},
    memorizedAt: verse.memorized_at,
    refreshStage: verse.refresh_stage,
    nextRefresh: verse.next_refresh,
    createdAt: verse.created_at,
    updatedAt: verse.updated_at,
  };
}

/**
 * The phone's list after the server answered: the server's verses in its order, except those in
 * `keepLocal` (changed here while the request was out, added since, or refused), which keep the
 * phone's copy.
 */
export function mergeServerList(
  local: MemorizeItem[],
  server: WireVerse[],
  keepLocal: Set<string>,
  renamed: { from: string; to: string }[]
): MemorizeItem[] {
  const to = new Map(renamed.map((r) => [r.from, r.to]));
  const byId = new Map<string, MemorizeItem>();
  for (const item of local) {
    const id = to.get(item.id) ?? item.id;
    if (!byId.has(id) || item.id === id) byId.set(id, { ...item, id });
  }
  const kept = new Set([...keepLocal].map((id) => to.get(id) ?? id));
  const removedThere = new Set(server.filter((v) => v.deleted_at !== null).map((v) => v.id));
  const out: MemorizeItem[] = [];
  const placed = new Set<string>();
  for (const verse of server) {
    if (verse.deleted_at !== null) continue;
    const mine = byId.get(verse.id);
    out.push(mine && kept.has(verse.id) ? mine : fromWire(verse, mine));
    placed.add(verse.id);
  }
  for (const item of byId.values()) {
    if (placed.has(item.id) || !kept.has(item.id) || removedThere.has(item.id)) continue;
    if (out.some((other) => sameVerses(other, item))) continue;
    out.unshift(item);
  }
  return out;
}

function tombstones(): WireVerse[] {
  return readPending().removed.map((r) => ({
    id: r.id,
    version_key: r.version,
    book_id: r.bookId,
    chapter_number: r.chapter,
    verse_start: r.verseStart,
    verse_end: r.verseEnd,
    step: 0,
    right: { blanks: 0, rebuild: 0, letters: 0, write: 0 },
    misses: { blanks: 0, rebuild: 0, letters: 0, write: 0 },
    memorized_at: null,
    refresh_stage: 0,
    next_refresh: null,
    created_at: r.createdAt,
    updated_at: r.at,
    deleted_at: r.at,
  }));
}

async function request(path: string, init: RequestInit = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await authenticatedFetch(`${resolveApiBaseUrl()}${path}`, {
      ...init,
      signal: controller.signal,
    });
    return { status: response.status, body: response.ok ? await response.json() : null };
  } finally {
    clearTimeout(timeout);
  }
}

/** One exchange with the server; true when there is more to send. */
async function exchange(userId: string): Promise<boolean> {
  const pending = readPending();
  const items = readItems();
  const changed = items.filter((item) => pending.changed.includes(item.id));
  const outgoing = [...changed.map(toWire), ...tombstones()].slice(0, PER_REQUEST);
  const sent = new Map(changed.map((item) => [item.id, synced(item)]));
  const sentRemovals = new Set(outgoing.filter((v) => v.deleted_at !== null).map((v) => v.id));

  let answer: SyncAnswer;
  if (outgoing.length === 0) {
    const { body } = await request('/memorize');
    if (!body) return false;
    answer = { verses: (body as { verses: WireVerse[] }).verses, renamed: [], rejected: [] };
  } else {
    const { status, body } = await request('/memorize/sync', {
      method: 'POST',
      body: JSON.stringify({ device_time: new Date().toISOString(), verses: outgoing }),
    });
    if (!body) {
      // A request the server refuses as a whole would be refused forever: drop it.
      if (status === 422) writePending({ ...readPending(), changed: [], removed: [] });
      return false;
    }
    answer = body as SyncAnswer;
  }
  if (memorizeOwner() !== userId) return false;

  const nowPending = readPending();
  const nowItems = readItems();
  const keepLocal = new Set(
    nowPending.changed.filter((id) => {
      const item = nowItems.find((i) => i.id === id);
      return !!item && (!sent.has(id) || sent.get(id) !== synced(item));
    })
  );
  const onServer = new Set(answer.verses.filter((v) => v.deleted_at === null).map((v) => v.id));
  const stillRefused = [
    ...new Set([...nowPending.refused, ...answer.rejected.map((r) => r.id)]),
  ].filter((id) => !onServer.has(id) && !keepLocal.has(id) && nowItems.some((i) => i.id === id));
  noteRenames(answer.renamed);
  writeItems(
    mergeServerList(nowItems, answer.verses, new Set([...keepLocal, ...stillRefused]), answer.renamed)
  );
  const to = new Map(answer.renamed.map((r) => [r.from, r.to]));
  writePending({
    changed: [...keepLocal].map((id) => to.get(id) ?? id),
    removed: nowPending.removed.filter((r) => !sentRemovals.has(r.id)),
    refused: stillRefused,
  });
  return outgoing.length === PER_REQUEST || keepLocal.size > 0;
}

function scheduleSync() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void syncMemorize();
  }, AFTER_CHANGE_MS);
}

/** Sends the signed-in account's changes and takes the server's list. Safe to call any time. */
export async function syncMemorize(): Promise<void> {
  if (inFlight) {
    again = true;
    return;
  }
  await memorizeReady();
  const userId = memorizeOwner();
  if (!userId) return;
  inFlight = true;
  let more = false;
  try {
    more = await exchange(userId);
  } catch {
    // Offline or the server is away: the changes stay marked for the next try.
  } finally {
    inFlight = false;
  }
  if (again || more) {
    again = false;
    if (more) scheduleSync();
    else await syncMemorize();
  }
}

// A change waits a moment, so a run of answers in a step goes as one request.
subscribeMemorize(() => {
  const marks = readPending();
  if (memorizeOwner() && marks.changed.length + marks.removed.length > 0) scheduleSync();
});
