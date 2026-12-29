/**
 * Search-as-you-type over verse text, for the Search sheet.
 *
 * Waits for a 250 ms typing pause (the same as web and the Jesus search).
 * React Query keys every search by its text, version and filters, so an
 * answer for text the user has typed past can never show, and leaving a key
 * aborts its request through the query's signal. The previous results stay on
 * screen while the next ones load, so the list doesn't flash empty between
 * keystrokes. The filters reset whenever the text changes.
 *
 * A word typed may also be Greek or Hebrew ("agape", "chesed", "G26"): the words it names come
 * with the search, and choosing one (`filters.word`) lists that word's verses in place of the
 * text matches, without losing the text search's counts.
 */

import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { useOfflineContext } from '@/contexts/OfflineContext';
import { isSearchable } from '@/lib/bible-search/search-words';
import type { VerseSearchFilters, VerseSearchPage } from '@/lib/bible-search/types';
import { findOriginalWords, searchOriginalWordVerses, searchVerses } from '@/services/bible-search';

const DEBOUNCE_MS = 250;
/** One word in letters (a transliteration) or a Strong's number: what may name a Greek or Hebrew word */
const ORIGINAL_WORD = /^(?:\p{L}[\p{L}\p{M}.'’-]{1,39}|[GHgh]\d{1,4})$/u;

function useDebounced(value: string, ms = DEBOUNCE_MS): string {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return debounced;
}

/**
 * `scopeBookId` limits the search to one book: the sheet sets it for "Amos day of the Lord" (the
 * words, in Amos; see utils/bible/bookScope). While it is set the chips' own filters are not used.
 */
export function useVerseSearch(
  query: string,
  versionKey: string,
  enabled: boolean,
  scopeBookId?: number
) {
  const { isOnline } = useOfflineContext();
  // The raw text, not trimmed: a trailing space tells the search the last
  // word is finished (no prefix match).
  const debounced = useDebounced(query);
  const active = enabled && isSearchable(debounced);
  const [filters, setFilters] = useState<VerseSearchFilters>({});

  const trimmed = debounced.trim();
  // biome-ignore lint/correctness/useExhaustiveDependencies: new text resets the filters
  useEffect(() => {
    setFilters({});
  }, [trimmed]);

  // The text search never sees `word`: a chosen word keeps its counts and chips as they were
  const effectiveFilters = useMemo<VerseSearchFilters>(
    () =>
      scopeBookId ? { book: scopeBookId } : { testament: filters.testament, book: filters.book },
    [scopeBookId, filters.testament, filters.book]
  );
  const word = scopeBookId ? undefined : filters.word;
  const shownFilters = useMemo<VerseSearchFilters>(
    () => (word ? { ...effectiveFilters, word } : effectiveFilters),
    [effectiveFilters, word]
  );

  const search = useInfiniteQuery({
    queryKey: ['bible-search', versionKey, debounced, effectiveFilters, isOnline],
    queryFn: ({ pageParam, signal }) =>
      searchVerses({
        q: debounced,
        versionKey,
        filters: effectiveFilters,
        cursor: pageParam,
        isOnline,
        signal,
      }),
    initialPageParam: null as string | null,
    getNextPageParam: (last: VerseSearchPage) => last.nextCursor,
    enabled: active,
    placeholderData: keepPreviousData,
    // Results only move when the server's popularity refresh runs (hourly).
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    retry: false,
    refetchOnWindowFocus: false,
  });

  const wordsAsked = enabled && isOnline && !scopeBookId && ORIGINAL_WORD.test(trimmed);
  const originalWords = useQuery({
    queryKey: ['original-words', trimmed.toLowerCase()],
    queryFn: ({ signal }) => findOriginalWords(trimmed, signal),
    enabled: wordsAsked,
    // The lexicon and the word index change only with a deploy
    staleTime: 60 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    retry: false,
    refetchOnWindowFocus: false,
  });

  const wordVerses = useInfiniteQuery({
    queryKey: ['original-word-verses', versionKey, word],
    queryFn: ({ pageParam, signal }) =>
      searchOriginalWordVerses({ strongs: word ?? '', versionKey, cursor: pageParam, signal }),
    initialPageParam: null as string | null,
    getNextPageParam: (last: VerseSearchPage) => last.nextCursor,
    enabled: active && !!word && isOnline,
    staleTime: 60 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    retry: false,
    refetchOnWindowFocus: false,
  });

  const firstPage = search.data?.pages[0];
  const shown = word ? wordVerses : search;
  const results = useMemo(
    () => (shown.data ? shown.data.pages.flatMap((p) => p.results) : []),
    [shown.data]
  );

  return {
    /** The search has something to show for (2+ letters typed). */
    active,
    /** Waiting for the typing pause or the first answer. */
    isPending: active && (debounced !== query || shown.isPending),
    isError: active && shown.isError,
    results: active ? results : [],
    totals: active ? (firstPage?.totals ?? null) : null,
    books: active ? (firstPage?.books ?? null) : null,
    source: firstPage?.source ?? 'online',
    hasMore: active && !!shown.hasNextPage,
    isLoadingMore: shown.isFetchingNextPage,
    loadMore: () => {
      if (shown.hasNextPage && !shown.isFetchingNextPage) void shown.fetchNextPage();
    },
    filters: shownFilters,
    setFilters,
    /** Greek and Hebrew words the text names, best first (none offline or while scoped to a book) */
    originalWords: active && wordsAsked ? (originalWords.data ?? []) : [],
    /** How many verses use the chosen word, once its first page is in */
    wordTotal: word ? (wordVerses.data?.pages[0]?.totals?.words ?? null) : null,
  };
}
