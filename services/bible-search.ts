/**
 * Bible search: GET /bible/search, falling back to the on-device index.
 *
 * Online results are the full search (exact phrase and all-words matches,
 * word endings, popular verses first). When the device is offline, or the
 * request fails, and the version has verses on the device, the offline index
 * answers instead (exact words only, Bible order); the page says which.
 */

import { resolveApiBaseUrl } from '@/lib/api/base-url';
import {
  type OriginalWord,
  VERSE_SEARCH_PAGE_SIZE,
  type VerseSearchFilters,
  type VerseSearchPage,
} from '@/lib/bible-search/types';
import { hasOfflineVerses, searchVersesOffline } from '@/services/offline/verse-search';

const BASE_URL = resolveApiBaseUrl();

/** A search that takes longer than this falls back to the device, when it can. */
const ONLINE_TIMEOUT_MS = 8000;

export interface VerseSearchRequest {
  q: string;
  versionKey: string;
  filters: VerseSearchFilters;
  cursor: string | null;
  /** NetInfo's view; false skips the network entirely. */
  isOnline: boolean;
  /** Aborts when the user has typed past this search. */
  signal?: AbortSignal;
}

export async function searchVersesOnline(req: VerseSearchRequest): Promise<VerseSearchPage> {
  const query: Record<string, string> = {
    q: req.q,
    bible_version: req.versionKey,
    limit: String(VERSE_SEARCH_PAGE_SIZE),
  };
  if (req.filters.testament) query.testament = req.filters.testament;
  if (req.filters.book) query.book = String(req.filters.book);
  if (req.cursor) query.cursor = req.cursor;

  // Its own controller, so a timeout and the caller's cancel both abort it.
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  req.signal?.addEventListener('abort', onAbort);
  const timer = setTimeout(() => controller.abort(), ONLINE_TIMEOUT_MS);
  try {
    // Public and identical for everyone, so no Authorization header.
    const res = await fetch(`${BASE_URL}/bible/search?${new URLSearchParams(query)}`, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`/bible/search -> HTTP ${res.status}`);
    const page = (await res.json()) as Omit<VerseSearchPage, 'source'>;
    return { ...page, source: 'online' };
  } finally {
    clearTimeout(timer);
    req.signal?.removeEventListener('abort', onAbort);
  }
}

export async function searchVerses(req: VerseSearchRequest): Promise<VerseSearchPage> {
  if (req.isOnline) {
    try {
      return await searchVersesOnline(req);
    } catch (error) {
      // The user typed past it: nothing to fall back for.
      if (req.signal?.aborted) throw error;
      if (!(await hasOfflineVerses(req.versionKey))) throw error;
    }
  } else if (!(await hasOfflineVerses(req.versionKey))) {
    throw new Error('Offline, and this version has no verses on the device');
  }
  return searchVersesOffline(req);
}

/** A request with the online search's timeout, aborted with the caller's signal too. */
async function getJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort);
  const timer = setTimeout(() => controller.abort(), ONLINE_TIMEOUT_MS);
  try {
    // Public and identical for everyone, so no Authorization header.
    const res = await fetch(`${BASE_URL}${path}`, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`${path.split('?')[0]} -> HTTP ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

/** The Greek and Hebrew words a search names ("agape", "chesed", "G26"), best first. */
export async function findOriginalWords(q: string, signal?: AbortSignal): Promise<OriginalWord[]> {
  const { words } = await getJson<{ words: OriginalWord[] }>(
    `/bible/search/original-words?${new URLSearchParams({ q })}`,
    signal
  );
  return words;
}

/**
 * The verses that use a Greek or Hebrew word, in Bible order, as a search page: every verse a
 * plain match, its total in `totals.words`. Online only: the word index lives on the server.
 */
export async function searchOriginalWordVerses(req: {
  strongs: string;
  versionKey: string;
  cursor: string | null;
  signal?: AbortSignal;
}): Promise<VerseSearchPage> {
  const query: Record<string, string> = {
    bible_version: req.versionKey,
    limit: String(VERSE_SEARCH_PAGE_SIZE),
  };
  if (req.cursor) query.cursor = req.cursor;
  const page = await getJson<{
    total: number;
    results: {
      bookId: number;
      bookName: string;
      chapter: number;
      verse: number;
      text: string | null;
    }[];
    nextCursor: string | null;
  }>(
    `/bible/search/original-words/${encodeURIComponent(req.strongs)}?${new URLSearchParams(query)}`,
    req.signal
  );
  return {
    results: page.results
      .filter((r) => r.text !== null)
      .map((r) => ({ ...r, text: r.text ?? '', match: 'words' as const, highlights: [] })),
    nextCursor: page.nextCursor,
    totals: { exact: 0, words: page.total },
    books: null,
    source: 'online',
  };
}
