// Custom React Query hooks wrapping the generated options

import {
  queryOptions,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  getStudyFor,
  getStudyLabels,
  type InductiveStudy,
  type StudyLabels,
} from '@versemate/studies';
import { useEffect, useMemo, useState } from 'react';
// Offline mode imports
import { BIBLE_BOOKS, getBookById } from '@/constants/bible-books';
import { useOfflineContext } from '@/contexts/OfflineContext';
import { usePreferredLanguage } from '@/hooks/use-preferred-language';
import { resolveApiBaseUrl } from '@/lib/api/base-url';
import { getAccessToken } from '@/lib/auth/token-storage';
import { perfTimer, perfTrace } from '@/lib/perf';
import {
  getLocalBibleChapter,
  getLocalCommentary,
  getLocalTopic,
  getLocalTopicExplanation,
  getLocalTopicExplanations,
  getLocalTopicReferences,
  hasLocalCommentary,
  upsertSingleCommentary,
} from '@/services/offline';
import { parseAndInjectVerses } from '@/services/offline/verse-parser.service';
import type { TopicCategory, TopicListItem } from '@/types/topics';
import type { ChapterContent, ExplanationContent } from './bible/types';
import {
  transformChapterResponse,
  transformExplanationResponse,
  transformTestamentsToBooks,
} from './bible/types';
import {
  deleteBibleBookBookmarkRemoveMutation,
  deleteBibleBookNoteRemoveMutation,
  deleteBibleHighlightByHighlightIdMutation,
  getBibleBookBookmarksByUserIdOptions,
  getBibleBookByBookIdByChapterNumberOptions,
  getBibleBookExplanationByBookIdByChapterNumberOptions,
  getBibleBookNotesByUserIdOptions,
  getBibleBooksOptions,
  getBibleChapterIdByBookIdByChapterNumberOptions,
  getBibleHighlightsByUserIdByBookIdByChapterNumberOptions,
  getBibleHighlightsByUserIdOptions,
  getBibleTestamentsOptions,
  getTopicsByIdExplanationOptions,
  getTopicsByIdOptions,
  getTopicsByIdReferencesOptions,
  getTopicsCategoriesOptions,
  getTopicsSearchOptions,
  postBibleBookBookmarkAddMutation,
  postBibleBookChapterLastReadMutation,
  postBibleBookChapterSaveLastReadMutation,
  postBibleBookNoteAddMutation,
  postBibleHighlightAddMutation,
  putBibleBookNoteUpdateMutation,
  putBibleHighlightByHighlightIdMutation,
} from './generated/@tanstack/react-query.gen';
import type { Options } from './generated/sdk.gen';
import type {
  DeleteBibleBookBookmarkRemoveData,
  DeleteBibleBookNoteRemoveData,
  DeleteBibleHighlightByHighlightIdData,
  GetBibleBookBookmarksByUserIdData,
  GetBibleBookNotesByUserIdData,
  GetBibleBooksData,
  GetBibleChapterIdByBookIdByChapterNumberData,
  GetBibleHighlightsByUserIdByBookIdByChapterNumberData,
  GetBibleHighlightsByUserIdData,
  GetBibleTestamentsData,
  GetBibleTestamentsResponse,
  GetTopicsCategoriesData,
  GetTopicsSearchResponse,
  PostBibleBookBookmarkAddData,
  PostBibleBookNoteAddData,
  PostBibleHighlightAddData,
  PutBibleBookNoteUpdateData,
  PutBibleHighlightByHighlightIdData,
} from './generated/types.gen';

// Note: Options type is already exported from sdk.gen via index.ts

/**
 * API topic item type from the search response
 * This matches the shape returned by the /topics/search endpoint
 */
type ApiTopicItem = GetTopicsSearchResponse['topics'][number];

// Bible Testaments
export const useBibleTestaments = (
  options?: Options<GetBibleTestamentsData>,
  queryOptions?: { enabled?: boolean }
) => {
  const query = useQuery({
    ...getBibleTestamentsOptions(options),
    // biome-ignore lint/suspicious/noExplicitAny: spreading caller-supplied query options into UseQueryOptions
    ...(queryOptions as any),
  });

  // Transform the response to return the testaments array with friendly property names.
  // Falls back to the local BIBLE_BOOKS constant (all 66 books, correct chapter counts)
  // so the navigation modal is usable offline even before any API response arrives.
  return {
    ...query,
    data: (query.data as GetBibleTestamentsResponse | undefined)?.testaments
      ? transformTestamentsToBooks((query.data as GetBibleTestamentsResponse).testaments)
      : BIBLE_BOOKS.map((b) => ({
          id: b.id,
          name: b.name,
          testament: b.testament,
          genre: 0,
          chapterCount: b.chapterCount,
        })),
  };
};

// Bible Books
export const useBibleBooks = (options?: Options<GetBibleBooksData>) =>
  useQuery(getBibleBooksOptions(options));

/**
 * Query key and fetch for one chapter: the device's copy when the book is downloaded, else the API.
 *
 * Shared by `useBibleChapter` and anything that loads chapters outside a component ("Highlight
 * all" reads a whole book), so both hit the same cache entries and the same text.
 */
export function bibleChapterQuery(
  bookId: number,
  chapterNumber: number,
  version: string | undefined,
  isLocal: boolean
) {
  const effectiveVersion = version || 'NASB1995'; // Default to NASB1995 if not specified
  // Use the generated query key so prefetch cache hits work
  const generatedOpts = getBibleBookByBookIdByChapterNumberOptions({
    path: { bookId: String(bookId), chapterNumber: String(chapterNumber) },
    query: version ? { versionKey: version } : undefined,
  });
  return {
    // isLocal is appended to the key so that the SQLite path and the network
    // path use separate cache entries. Without this, a chapter loaded online
    // (API response cached under the base key with staleTime:Infinity) would
    // be served stale when the user goes offline, bypassing the SQLite read
    // and returning null because the transform chain doesn't match.
    queryKey: [...generatedOpts.queryKey, isLocal],
    queryFn: async ({ signal }: { signal?: AbortSignal }) => {
      if (isLocal) {
        const verses = await getLocalBibleChapter(effectiveVersion, bookId, chapterNumber);
        if (!verses || verses.length === 0) return null;

        const bookInfo = getBookById(bookId);

        // Transform local data to match API response shape
        return {
          bookId,
          bookName: bookInfo?.name || `Book ${bookId}`,
          chapterNumber,
          testament: bookInfo?.testament || 'OT',
          title: `${bookInfo?.name || ''} ${chapterNumber}`,
          sections: [
            {
              subtitle: null,
              startVerse: verses[0].verse_number,
              endVerse: verses[verses.length - 1].verse_number,
              verses: verses.map((v) => ({
                number: v.verse_number,
                text: v.text,
                verseNumber: v.verse_number,
              })),
            },
          ],
        };
      }

      // Remote fetch — reuse generatedOpts so the cache key matches prefetch
      if (!generatedOpts.queryFn) {
        throw new Error('Query function not defined');
      }

      const response = await generatedOpts.queryFn({
        queryKey: generatedOpts.queryKey || [],
        meta: undefined,
        signal,
        // biome-ignore lint/suspicious/noExplicitAny: React Query queryFn context shape not fully typed in generated client
      } as any);

      return response;
    },
  };
}

/** A chapter query's data as the reader uses it: sections of verses, from either source. */
// biome-ignore lint/suspicious/noExplicitAny: the query returns the local shape or the API's
export function chapterFromQueryData(data: any): ChapterContent | null {
  return data
    ? 'sections' in data
      ? (data as ChapterContent) // Already transformed (local path)
      : 'book' in data
        ? transformChapterResponse(data)
        : null
    : null;
}

// Bible Chapter - wrapper for simpler API with Offline Support
export const useBibleChapter = (
  bookId: number,
  chapterNumber: number,
  version?: string,
  options?: { enabled?: boolean }
) => {
  const { downloadedBibleBooks, isInitialized } = useOfflineContext();
  const effectiveVersion = version || 'NASB1995'; // Default to NASB1995 if not specified
  // Book-level granularity: only treat as local if THIS specific book is downloaded.
  // Version-level checks masked deletions of individual books, since the version would
  // still be listed as "downloaded" when 65/66 books remained.
  // Default to {} for tests that mock useOfflineContext with a partial object.
  const isLocal = (downloadedBibleBooks?.[effectiveVersion] || []).includes(bookId);

  console.log(
    '[useBibleChapter] book=%d ch=%d version=%s isLocal=%s',
    bookId,
    chapterNumber,
    version ?? '(undefined→NASB1995)',
    isLocal
  );

  const query = useQuery({
    ...bibleChapterQuery(bookId, chapterNumber, version, isLocal),
    staleTime: Number.POSITIVE_INFINITY, // Bible text is immutable within a session
    // Must be 'always' so the queryFn runs when offline. The default 'online'
    // mode pauses queries when there is no network, which would prevent the
    // isLocal=true path from reading SQLite and always show the offline screen.
    networkMode: 'always',
    // Always refetch when connectivity returns, even though staleTime: Infinity
    // would otherwise suppress it — covers the case where the user was on the
    // OfflineContentUnavailable screen and the previous fetch errored out.
    refetchOnReconnect: 'always',
    // isInitialized gates the query so a cold offline open doesn't fire a
    // network fetch before SQLite is ready — which would cache an error and
    // leave the screen stuck on OfflineContentUnavailable even when the book
    // is downloaded. The chapter screen shows a skeleton until isInitialized.
    enabled: isInitialized && (options?.enabled ?? true) && bookId > 0 && chapterNumber > 0,
  });

  return {
    ...query,
    data: chapterFromQueryData(query.data),
    isLocal,
  };
};

// Bible Chapter Explanation - wrapper for simpler API with Offline Support
export const useBibleChapterExplanation = (
  bookId: number,
  chapterNumber: number,
  explanationType?: string,
  language?: string,
  version?: string,
  enabled = true
) => {
  const { downloadedCommentaryLanguages, downloadedBibleVersions, isInitialized } =
    useOfflineContext();
  const effectiveLanguage = language || 'en';
  const effectiveVersion = version || 'NASB1995';

  // Match language code flexibly: try exact match first, then short code (e.g., 'en' from 'en-US')
  const shortCode = effectiveLanguage.split('-')[0].toLowerCase();
  const matchedLocalLanguage = downloadedCommentaryLanguages.find(
    (dl) =>
      dl === effectiveLanguage || dl === shortCode || dl.split('-')[0].toLowerCase() === shortCode
  );
  const localLanguage = matchedLocalLanguage || effectiveLanguage;

  // Use the generated query key so prefetch cache hits work.
  // Thread the picker's bible_version through so the backend renders any
  // verse references inside the commentary using the user's selected
  // translation rather than silently defaulting to NASB1995.
  const generatedExplOpts = getBibleBookExplanationByBookIdByChapterNumberOptions({
    path: { bookId: String(bookId), chapterNumber: String(chapterNumber) },
    query: {
      ...(explanationType && { explanationType }),
      ...(language && { lang: language }),
      ...(version && { bible_version: version }),
      // biome-ignore lint/suspicious/noExplicitAny: optional query params not reflected in generated strict type
    } as any,
  });

  const query = useQuery({
    queryKey: generatedExplOpts.queryKey,
    staleTime: 1000 * 60 * 30, // AI explanations: 30 min stale time
    // Must be 'always' so the queryFn runs when offline — mirrors useBibleChapter
    // above. React Query's default 'online' mode pauses the query whenever
    // NetInfo reports no connection (the onlineManager bridge in app/_layout.tsx
    // keys off state.isConnected), which stops the SQLite-first read below from
    // ever executing. The result: a downloaded commentary shows a perpetual
    // skeleton / OfflineContentUnavailable even though it is cached locally —
    // the offline-Insight bug Andy reported. Bible text worked offline only
    // because useBibleChapter already sets this.
    networkMode: 'always',
    // Recover from the OfflineContentUnavailable state the instant connectivity
    // returns (the 30-min staleTime would otherwise suppress the refetch).
    refetchOnReconnect: 'always',
    queryFn: async ({ signal }) => {
      // Which path served this read, and what each step cost — see perfTrace.
      const total = perfTimer();
      const trace: Record<string, unknown> = {
        type: explanationType,
        book: bookId,
        ch: chapterNumber,
        lang: language ?? null,
        version: effectiveVersion,
        offlineReady: isInitialized,
        localEligible: Boolean(
          explanationType && downloadedBibleVersions.includes(effectiveVersion)
        ),
        downloadedVersions: downloadedBibleVersions,
        commentaryLangs: downloadedCommentaryLanguages,
      };
      // Try local SQLite first, regardless of whether the full language bundle
      // is "downloaded" — a single explanation may have been auto-cached on a
      // previous view (see `upsertSingleCommentary` below). This also powers the
      // per-item "Available offline" badge downstream.
      //
      // Caveat: the commentary text contains `{verse:BookName ch:vs}`
      // placeholders that need to be replaced with the actual verse text from
      // the user's selected Bible version. We can only do that locally for
      // versions whose verses we've downloaded; for everything else we MUST
      // fall through to the remote fetch (which has the full verse table and
      // does the substitution server-side). Returning the cached commentary
      // here without resolving placeholders surfaces raw `{verse:Genesis 1:1}`
      // strings to the user, which is exactly the bug Andy hit when switching
      // to VDC/RIV/etc. on a device that only had NASB1995 downloaded.
      if (explanationType && downloadedBibleVersions.includes(effectiveVersion)) {
        const candidates = Array.from(
          new Set([localLanguage, effectiveLanguage, shortCode].filter(Boolean))
        ) as string[];
        try {
          for (const lang of candidates) {
            const tRead = perfTimer();
            const explanation = await getLocalCommentary(
              lang,
              bookId,
              chapterNumber,
              explanationType
            );
            trace[`localReadMs_${lang}`] = tRead();
            if (explanation) {
              const tInject = perfTimer();
              const content = await parseAndInjectVerses(
                explanation.explanation,
                effectiveVersion,
                {
                  includeVerseNumbers: false,
                }
              );
              trace.injectMs = tInject();
              perfTrace('explanation.fetch', { ...trace, path: 'local', lang, totalMs: total() });
              return {
                bookId: explanation.book_id,
                chapterNumber: explanation.chapter_number,
                type: explanation.type,
                content,
                languageCode: explanation.language_code,
                explanationId: explanation.explanation_id ?? null,
              };
            }
          }
        } catch (error) {
          // SQLite unavailable — skip local probe, fall through to remote.
          trace.localError = String(error);
        }
      }

      // Remote fetch — reuse generatedExplOpts so the cache key matches prefetch
      if (!generatedExplOpts.queryFn) {
        throw new Error('Query function not defined');
      }

      const tRemote = perfTimer();
      let response: Awaited<ReturnType<NonNullable<typeof generatedExplOpts.queryFn>>>;
      try {
        response = await generatedExplOpts.queryFn({
          queryKey: generatedExplOpts.queryKey || [],
          meta: undefined,
          signal,
          // biome-ignore lint/suspicious/noExplicitAny: React Query queryFn context shape not fully typed in generated client
        } as any);
      } catch (error) {
        perfTrace('explanation.fetch', {
          ...trace,
          path: 'remote',
          remoteMs: tRemote(),
          error: String(error),
          totalMs: total(),
        });
        throw error;
      }
      trace.remoteMs = tRemote();

      // Auto-cache explanation to SQLite for future offline use. Awaited so that
      // the SQLite row exists by the time the hook's post-fetch effect checks for it
      // (which drives the "Available offline" badge).
      if (response && 'explanation' in response && explanationType) {
        // biome-ignore lint/suspicious/noExplicitAny: response shape varies between generated types
        const r = response as any;
        const expl = r.explanation;
        if (expl && typeof expl === 'object') {
          try {
            await upsertSingleCommentary(expl.language_code ?? effectiveLanguage, {
              explanation_id: expl.explanation_id ?? 0,
              book_id: expl.book_id ?? bookId,
              chapter_number: expl.chapter_number ?? chapterNumber,
              verse_start: expl.verse_start ?? null,
              verse_end: expl.verse_end ?? null,
              type: expl.type ?? explanationType,
              explanation: expl.explanation ?? '',
              language_code: expl.language_code ?? effectiveLanguage,
            });
          } catch {
            // Non-fatal — cache miss is recoverable on next fetch.
          }
        }
      }

      perfTrace('explanation.fetch', { ...trace, path: 'remote', totalMs: total() });
      return response;
    },
    enabled: enabled && bookId > 0 && chapterNumber > 0 && Boolean(explanationType),
  });

  // Per-item SQLite probe: flip the "Available offline" badge when the current
  // explanation is persisted locally. A queryFn-side sentinel won't do — React
  // Query serves from memory without re-running queryFn, so the flag would go
  // stale after auto-cache writes.
  const [hasLocalExplanation, setHasLocalExplanation] = useState(false);
  // `query.data` is an intentional EXTRA dependency, not an oversight: BUG-008 (Andy
  // 2026-05-02). The suppression that used to sit here no longer matches anything the
  // linter reports, so it is gone rather than silently rotting — the reasoning is the
  // part worth keeping. The effect
  // doesn't read `query.data` directly but must re-run the SQLite probe each
  // time the remote response settles so the "Available offline" badge reflects
  // rows that the queryFn auto-cached after fetch.
  useEffect(() => {
    if (!explanationType || bookId <= 0 || chapterNumber <= 0) {
      setHasLocalExplanation(false);
      return;
    }
    let cancelled = false;
    (async () => {
      // Candidates cover the three shapes a language code might take in the
      // table (explicit match via user preferences vs. API-supplied code vs.
      // legacy short-code rows). Collapsed into one `IN (...)` query so this
      // effect stays to a single DB round-trip regardless of tab count.
      const candidates = Array.from(
        new Set([localLanguage, effectiveLanguage, shortCode].filter(Boolean))
      ) as string[];
      try {
        const found = await hasLocalCommentary(candidates, bookId, chapterNumber, explanationType);
        if (!cancelled) setHasLocalExplanation(found);
      } catch {
        // SQLite unavailable (tests without native mock, or transient init
        // failure) — treat as not-cached.
        if (!cancelled) setHasLocalExplanation(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    localLanguage,
    effectiveLanguage,
    shortCode,
    bookId,
    chapterNumber,
    explanationType,
    query.data,
  ]);

  // BUG-008 (Andy 2026-05-02): the "Available offline" badge previously fired
  // for ANY explanation present in SQLite, including rows auto-cached on first
  // view. Users expected the badge to mean "I downloaded this for offline use,"
  // not "the app silently cached this." Tighten the rule so the badge only
  // shows when the user has explicitly downloaded the language's commentary
  // bundle (matchedLocalLanguage is non-null only when the language is in
  // downloadedCommentaryLanguages from OfflineContext). Auto-cached rows still
  // exist in SQLite and continue to power offline reading; they just don't
  // earn the badge anymore.
  const isLocalData = matchedLocalLanguage != null && hasLocalExplanation && query.data != null;

  return {
    ...query,
    isLocalData,
    data: (query.data
      ? 'content' in query.data
        ? query.data // Already transformed (local path)
        : 'explanation' in query.data
          ? // biome-ignore lint/suspicious/noExplicitAny: generated response union type requires cast for transformer
            transformExplanationResponse(query.data as any)
          : null
      : null) as ExplanationContent | null | undefined,
  };
};

// Bible Chapter ID
export const useBibleChapterId = (options: Options<GetBibleChapterIdByBookIdByChapterNumberData>) =>
  useQuery(getBibleChapterIdByBookIdByChapterNumberOptions(options));

// Save Last Read - wraps mutation to accept simple object instead of Options<T>
export const useSaveLastRead = () => {
  const mutation = useMutation(postBibleBookChapterSaveLastReadMutation());

  return {
    ...mutation,
    mutate: (params: { user_id: string; book_id: number; chapter_number: number }) => {
      mutation.mutate({
        // biome-ignore lint/suspicious/noExplicitAny: generated mutation body type doesn't accept plain object
        body: params as any,
      });
    },
  };
};

// Get Last Read - wraps the POST mutation as a query for convenience
export const useLastRead = (userId: string) => {
  const mutation = useMutation(postBibleBookChapterLastReadMutation());

  // Auto-fetch on mount (only if userId is provided)
  // biome-ignore lint/correctness/useExhaustiveDependencies: mutation.mutate is stable from React Query
  useEffect(() => {
    if (userId) {
      // biome-ignore lint/suspicious/noExplicitAny: generated mutation body type doesn't accept plain object
      mutation.mutate({ body: { user_id: userId } as any });
    }
  }, [userId]);

  return {
    data:
      mutation.data && 'result' in mutation.data
        ? (mutation.data.result as Record<string, unknown>)
        : {},
    isPending: mutation.isPending,
    isIdle: mutation.isIdle,
    isLoading: mutation.isPending, // Backwards compat
    isSuccess: mutation.isSuccess,
    isError: mutation.isError,
    error: mutation.error,
  };
};

// Bookmarks
export const useAddBookmark = (options?: Partial<Options<PostBibleBookBookmarkAddData>>) =>
  useMutation(postBibleBookBookmarkAddMutation(options));

export const useRemoveBookmark = (options?: Partial<Options<DeleteBibleBookBookmarkRemoveData>>) =>
  useMutation(deleteBibleBookBookmarkRemoveMutation(options));

export const useBookmarks = (options: Options<GetBibleBookBookmarksByUserIdData>) =>
  useQuery(getBibleBookBookmarksByUserIdOptions(options));

// Notes
export const useAddNote = (options?: Partial<Options<PostBibleBookNoteAddData>>) =>
  useMutation(postBibleBookNoteAddMutation(options));

export const useUpdateNote = (options?: Partial<Options<PutBibleBookNoteUpdateData>>) =>
  useMutation(putBibleBookNoteUpdateMutation(options));

export const useRemoveNote = (options?: Partial<Options<DeleteBibleBookNoteRemoveData>>) =>
  useMutation(deleteBibleBookNoteRemoveMutation(options));

export const useNotes = (options: Options<GetBibleBookNotesByUserIdData>) =>
  useQuery(getBibleBookNotesByUserIdOptions(options));

// Highlights
export const useAddHighlight = (options?: Partial<Options<PostBibleHighlightAddData>>) =>
  useMutation(postBibleHighlightAddMutation(options));

export const useUpdateHighlight = (
  options?: Partial<Options<PutBibleHighlightByHighlightIdData>>
) => useMutation(putBibleHighlightByHighlightIdMutation(options));

export const useRemoveHighlight = (
  options?: Partial<Options<DeleteBibleHighlightByHighlightIdData>>
) => useMutation(deleteBibleHighlightByHighlightIdMutation(options));

export const useHighlights = (options: Options<GetBibleHighlightsByUserIdData>) =>
  useQuery(getBibleHighlightsByUserIdOptions(options));

export const useChapterHighlights = (
  options: Options<GetBibleHighlightsByUserIdByBookIdByChapterNumberData>
) => useQuery(getBibleHighlightsByUserIdByBookIdByChapterNumberOptions(options));

// Reading Mode Hooks (Summary, ByLine, Detailed)
// These hooks fetch chapter content and explanation data

/**
 * Fetch chapter content with transformations
 */
export const useBibleChapterContent = (bookId: number, chapterNumber: number) => {
  const query = useQuery(
    getBibleBookByBookIdByChapterNumberOptions({
      path: { bookId: String(bookId), chapterNumber: String(chapterNumber) },
    })
  );

  return {
    ...query,
    data:
      query.data && 'book' in query.data
        ? // biome-ignore lint/suspicious/noExplicitAny: generated response union type requires cast for transformer
          transformChapterResponse(query.data as any)
        : null,
  };
};

/**
 * Fetch explanation for a chapter
 */
const useBibleExplanation = (
  bookId: number,
  chapterNumber: number,
  explanationType?: string,
  language?: string
) => {
  const query = useQuery({
    ...getBibleBookExplanationByBookIdByChapterNumberOptions({
      path: { bookId: String(bookId), chapterNumber: String(chapterNumber) },
      query: {
        ...(explanationType && { explanationType }),
        ...(language && { lang: language }),
        // biome-ignore lint/suspicious/noExplicitAny: optional query params not reflected in generated strict type
      } as any,
    }),
    enabled: bookId > 0 && chapterNumber > 0 && Boolean(explanationType), // Only fetch when valid parameters
  });

  return {
    ...query,
    data:
      query.data && 'explanation' in query.data
        ? // biome-ignore lint/suspicious/noExplicitAny: generated response union type requires cast for transformer
          transformExplanationResponse(query.data as any)
        : null,
  };
};

// Export reading mode hooks
export { useBibleExplanation };

export const useBibleSummary = (
  bookId: number,
  chapterNumber: number,
  version?: string,
  options?: { enabled?: boolean; language?: string }
) => {
  return useBibleChapterExplanation(
    bookId,
    chapterNumber,
    'summary',
    options?.language,
    version,
    options?.enabled
  );
};

export const useBibleByLine = (
  bookId: number,
  chapterNumber: number,
  version?: string,
  options?: { enabled?: boolean; language?: string }
) => {
  return useBibleChapterExplanation(
    bookId,
    chapterNumber,
    'byline',
    options?.language,
    version,
    options?.enabled
  );
};

export const useBibleDetailed = (
  bookId: number,
  chapterNumber: number,
  _queryKey?: unknown,
  options?: { enabled?: boolean; language?: string }
) => {
  return useBibleChapterExplanation(
    bookId,
    chapterNumber,
    'detailed',
    options?.language,
    undefined,
    options?.enabled
  );
};

// Prefetch hooks for next/previous chapters (with cross-book + explanation prefetch)
export const usePrefetchNextChapter = (
  bookId: number,
  currentChapter: number,
  totalChapters: number | undefined
) => {
  const queryClient = useQueryClient();
  const preferredLanguage = usePreferredLanguage();

  useEffect(() => {
    // Skip prefetch until the book's real chapter count is known. Without this guard
    // a stale fallback (e.g. 50) on a short book like Galatians would request
    // Galatians 7 and 404, instead of crossing into the next book.
    if (!totalChapters) return;

    let nextBookId = bookId;
    let nextChapter = currentChapter + 1;

    if (nextChapter > totalChapters) {
      // Cross-book: go to chapter 1 of the next book
      const currentIndex = BIBLE_BOOKS.findIndex((b) => b.id === bookId);
      if (currentIndex >= 0 && currentIndex < BIBLE_BOOKS.length - 1) {
        nextBookId = BIBLE_BOOKS[currentIndex + 1].id;
        nextChapter = 1;
      } else {
        return; // At the very end of the Bible
      }
    }

    // Prefetch chapter text
    queryClient.prefetchQuery(
      getBibleBookByBookIdByChapterNumberOptions({
        path: { bookId: String(nextBookId), chapterNumber: String(nextChapter) },
      })
    );

    // Prefetch summary explanation
    queryClient.prefetchQuery(
      getBibleBookExplanationByBookIdByChapterNumberOptions({
        path: { bookId: String(nextBookId), chapterNumber: String(nextChapter) },
        // biome-ignore lint/suspicious/noExplicitAny: optional query params not reflected in generated strict type
        query: { explanationType: 'summary', lang: preferredLanguage } as any,
      })
    );
  }, [queryClient, bookId, currentChapter, totalChapters, preferredLanguage]);
};

export const usePrefetchPreviousChapter = (bookId: number, currentChapter: number) => {
  const queryClient = useQueryClient();
  const preferredLanguage = usePreferredLanguage();

  useEffect(() => {
    let prevBookId = bookId;
    let prevChapter = currentChapter - 1;

    if (prevChapter < 1) {
      // Cross-book: go to last chapter of the previous book
      const currentIndex = BIBLE_BOOKS.findIndex((b) => b.id === bookId);
      if (currentIndex > 0) {
        const prevBook = BIBLE_BOOKS[currentIndex - 1];
        prevBookId = prevBook.id;
        prevChapter = prevBook.chapterCount;
      } else {
        return; // At the very beginning of the Bible
      }
    }

    // Prefetch chapter text
    queryClient.prefetchQuery(
      getBibleBookByBookIdByChapterNumberOptions({
        path: { bookId: String(prevBookId), chapterNumber: String(prevChapter) },
      })
    );

    // Prefetch summary explanation
    queryClient.prefetchQuery(
      getBibleBookExplanationByBookIdByChapterNumberOptions({
        path: { bookId: String(prevBookId), chapterNumber: String(prevChapter) },
        // biome-ignore lint/suspicious/noExplicitAny: optional query params not reflected in generated strict type
        query: { explanationType: 'summary', lang: preferredLanguage } as any,
      })
    );
  }, [queryClient, bookId, currentChapter, preferredLanguage]);
};

// ============================================================================
// TOPICS HOOKS
// ============================================================================

/**
 * Fetch all available topic categories
 * Returns: { categories: string[] }
 */
export const useTopicsCategories = (options?: Options<GetTopicsCategoriesData>) => {
  const query = useQuery(getTopicsCategoriesOptions(options));

  return {
    ...query,
    data: query.data && 'categories' in query.data ? query.data.categories : [],
  };
};

/**
 * Search/fetch topics by category
 * @param category - Category to filter by (e.g., "EVENT", "PROPHECY", "PARABLE")
 * @param options - Additional query options (e.g., { enabled: false })
 */
export const useTopicsSearch = (category: string, options?: { enabled?: boolean }) => {
  const query = useQuery({
    ...getTopicsSearchOptions({
      query: {
        category,
      },
    }),
    enabled: Boolean(category), // Only fetch when category is provided
    // biome-ignore lint/suspicious/noExplicitAny: spreading caller-supplied query options
    ...(options as any), // Allow overriding options like enabled
  });

  // Extract topics array from response, defaulting to empty array
  // Use type assertion since TypeScript can't narrow the type through property check
  const topics: ApiTopicItem[] =
    query.data && typeof query.data === 'object' && 'topics' in query.data
      ? (query.data as GetTopicsSearchResponse).topics
      : [];

  return {
    ...query,
    data: topics,
  };
};

/**
 * Category order for global topic navigation
 * This defines the canonical order of categories when navigating across all topics
 */
const CATEGORY_ORDER: TopicCategory[] = ['EVENT', 'PROPHECY', 'PARABLE', 'THEME'];

/**
 * Helper function to convert API topic items to TopicListItem with category
 */
function mapTopicsWithCategory(topics: ApiTopicItem[], category: TopicCategory): TopicListItem[] {
  return topics.map((topic) => ({
    topic_id: topic.topic_id,
    name: topic.name,
    description: typeof topic.description === 'string' ? topic.description : undefined,
    sort_order: typeof topic.sort_order === 'number' ? topic.sort_order : 0,
    category,
  }));
}

/**
 * Fetch all topics from all categories combined into a single sorted array
 *
 * This hook is used for global circular navigation across all topics.
 * Topics are sorted by:
 * 1. Category order: EVENT -> PROPHECY -> PARABLE -> THEME
 * 2. Within each category: by sort_order
 *
 * @returns Combined loading/error states and the merged sorted array of all topics
 */
export const useAllTopics = () => {
  // Fetch topics from each category
  const eventQuery = useTopicsSearch('EVENT');
  const prophecyQuery = useTopicsSearch('PROPHECY');
  const parableQuery = useTopicsSearch('PARABLE');
  const themeQuery = useTopicsSearch('THEME');

  // Combined loading state - true if ANY category is still loading
  const isLoading =
    eventQuery.isLoading ||
    prophecyQuery.isLoading ||
    parableQuery.isLoading ||
    themeQuery.isLoading;

  // Combined error state - true if ANY category has an error
  const isError =
    eventQuery.isError || prophecyQuery.isError || parableQuery.isError || themeQuery.isError;

  // Combine and sort all topics
  // Memoized to prevent unnecessary recalculations
  const data = useMemo((): TopicListItem[] => {
    // If still loading, return empty array
    if (isLoading) {
      return [];
    }

    // Map each category's topics with their category field
    const categoryDataMap: Record<TopicCategory, TopicListItem[]> = {
      EVENT: mapTopicsWithCategory(eventQuery.data, 'EVENT'),
      PROPHECY: mapTopicsWithCategory(prophecyQuery.data, 'PROPHECY'),
      PARABLE: mapTopicsWithCategory(parableQuery.data, 'PARABLE'),
      THEME: mapTopicsWithCategory(themeQuery.data, 'THEME'),
    };

    // Combine in category order, with topics within each category sorted by sort_order
    const allTopics: TopicListItem[] = [];
    for (const category of CATEGORY_ORDER) {
      const categoryTopics = categoryDataMap[category];
      // Sort by sort_order within category (API may not guarantee order)
      categoryTopics.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
      allTopics.push(...categoryTopics);
    }

    return allTopics;
  }, [isLoading, eventQuery.data, prophecyQuery.data, parableQuery.data, themeQuery.data]);

  return {
    data,
    isLoading,
    isError,
    // Expose individual query states for debugging if needed
    queries: {
      event: eventQuery,
      prophecy: prophecyQuery,
      parable: parableQuery,
      theme: themeQuery,
    },
  };
};

/**
 * Fetch topic details by ID with verse placeholder replacement (Offline Aware)
 * Tries local SQLite first if topics are downloaded, then falls back to remote API.
 * Returns topic info, references content, and all explanation types.
 */
export const useTopicById = (
  topicId: string,
  bibleVersion?: string,
  options?: { enabled?: boolean }
) => {
  const { downloadedTopicLanguages, downloadedBibleVersions } = useOfflineContext();
  const hasLocalTopics = downloadedTopicLanguages.length > 0;
  const effectiveVersion = bibleVersion || 'NASB1995';
  const canParseVerses = downloadedBibleVersions.includes(effectiveVersion);
  const preferredLanguage = usePreferredLanguage();

  const query = useQuery({
    queryKey: ['topic-by-id', topicId, bibleVersion, preferredLanguage],
    queryFn: async () => {
      // Try local first if topics are downloaded
      if (hasLocalTopics) {
        const topic = await getLocalTopic(topicId, preferredLanguage);
        if (topic) {
          // Fetch explanations and references in parallel
          const [explanations, refData] = await Promise.all([
            getLocalTopicExplanations(topicId, preferredLanguage),
            getLocalTopicReferences(topicId),
          ]);

          // Build explanation object with verse injection
          const explanationMap: Record<string, string> = {};
          for (const expl of explanations) {
            let text = expl.explanation;
            if (canParseVerses) {
              text = await parseAndInjectVerses(text, effectiveVersion, {
                includeReference: true,
                includeVerseNumbers: false,
              });
            }
            explanationMap[expl.type] = text;
          }

          // Process references content with verse injection
          let referencesContent: string | null = null;
          if (refData?.reference_content) {
            referencesContent = canParseVerses
              ? await parseAndInjectVerses(refData.reference_content, effectiveVersion, {
                  includeReference: true,
                  includeVerseNumbers: true,
                })
              : refData.reference_content;
          }

          return {
            topic: {
              topic_id: topic.topic_id,
              name: topic.name,
              description: topic.content,
              category: topic.category,
              sort_order: topic.sort_order,
              language_code: topic.language_code,
            },
            references: referencesContent ? { content: referencesContent } : null,
            explanation: {
              summary: explanationMap.summary || 'No summary explanation available.',
              byline: explanationMap.byline || 'No byline explanation available.',
              detailed: explanationMap.detailed || 'No detailed explanation available.',
            },
          };
        }
        // Topic not found locally — fall through to remote
      }

      // Remote fetch (also serves as fallback when local returns null)
      const options = getTopicsByIdOptions({
        path: { id: topicId },
        // biome-ignore lint/suspicious/noExplicitAny: optional query params not reflected in generated strict type
        query: bibleVersion ? ({ bible_version: bibleVersion } as any) : undefined,
      });

      if (!options.queryFn) {
        throw new Error('Query function not defined');
      }

      const response = await options.queryFn({
        queryKey: options.queryKey || [],
        meta: undefined,
        signal: new AbortController().signal,
        // biome-ignore lint/suspicious/noExplicitAny: React Query queryFn context shape not fully typed in generated client
      } as any);
      return response;
    },
    enabled: (options?.enabled ?? true) && Boolean(topicId),
  });

  return {
    ...query,
    data: query.data && 'topic' in query.data ? query.data : null,
  };
};

/**
 * Fetch topic Bible references (Offline Aware)
 * Tries local SQLite first (with verse injection), then falls back to remote API.
 */
export const useTopicReferences = (
  topicId: string,
  version?: string,
  options?: { enabled?: boolean }
) => {
  const { downloadedTopicLanguages, downloadedBibleVersions } = useOfflineContext();
  const hasLocalTopics = downloadedTopicLanguages.length > 0;
  const effectiveVersion = version || 'NASB1995';

  const query = useQuery({
    queryKey: ['topic-references', topicId, version],
    queryFn: async () => {
      if (hasLocalTopics) {
        const refData = await getLocalTopicReferences(topicId);
        if (refData?.reference_content) {
          // Parse and inject verses if Bible version is downloaded
          let content = refData.reference_content;
          if (downloadedBibleVersions.includes(effectiveVersion)) {
            content = await parseAndInjectVerses(content, effectiveVersion, {
              includeReference: true,
              includeVerseNumbers: true,
            });
          }
          return { references: { content } };
        }
        // No local references — fall through to remote
      }

      const options = getTopicsByIdReferencesOptions({
        path: { id: topicId },
        query: version ? { version } : undefined,
      });

      if (!options.queryFn) {
        throw new Error('Query function not defined');
      }

      const response = await options.queryFn({
        queryKey: options.queryKey || [],
        meta: undefined,
        signal: new AbortController().signal,
        // biome-ignore lint/suspicious/noExplicitAny: React Query queryFn context shape not fully typed in generated client
      } as any);
      return response;
    },
    enabled: (options?.enabled ?? true) && Boolean(topicId),
  });

  return {
    ...query,
    data: query.data && 'references' in query.data ? query.data.references : null,
  };
};

/**
 * Fetch topic explanation with verse placeholder replacement (Offline Aware)
 * Tries local SQLite first (from topic_explanations table), then falls back to remote API.
 */
export const useTopicExplanation = (
  topicId: string,
  type?: 'summary' | 'byline' | 'detailed',
  lang?: string,
  bibleVersion?: string,
  options?: { enabled?: boolean }
) => {
  const { downloadedTopicLanguages, downloadedBibleVersions } = useOfflineContext();
  const hasLocalTopics = downloadedTopicLanguages.length > 0;
  const effectiveVersion = bibleVersion || 'NASB1995';
  const explanationType = type || 'detailed';
  const preferredLanguage = usePreferredLanguage();
  const effectiveLang = lang || preferredLanguage;

  const query = useQuery({
    queryKey: ['topic-explanation', topicId, type, effectiveLang, bibleVersion],
    queryFn: async () => {
      if (hasLocalTopics) {
        const explanation = await getLocalTopicExplanation(topicId, explanationType, effectiveLang);
        if (explanation) {
          let content = explanation.explanation;
          if (downloadedBibleVersions.includes(effectiveVersion)) {
            content = await parseAndInjectVerses(content, effectiveVersion, {
              includeReference: true,
              includeVerseNumbers: false,
            });
          }

          return {
            explanation: {
              book_id: 0,
              chapter_number: 0,
              type: explanationType,
              explanation: content,
              explanation_id: 0,
              language_code: explanation.language_code,
            },
          };
        }
        // Explanation not found locally — fall through to remote
      }

      const options = getTopicsByIdExplanationOptions({
        path: { id: topicId },
        query: {
          ...(type && { type }),
          ...(lang && { lang }),
          ...(bibleVersion && { bible_version: bibleVersion }),
          // biome-ignore lint/suspicious/noExplicitAny: optional query params not reflected in generated strict type
        } as any,
      });

      if (!options.queryFn) {
        throw new Error('Query function not defined');
      }

      const response = await options.queryFn({
        queryKey: options.queryKey || [],
        meta: undefined,
        signal: new AbortController().signal,
        // biome-ignore lint/suspicious/noExplicitAny: React Query queryFn context shape not fully typed in generated client
      } as any);
      return response;
    },
    enabled: (options?.enabled ?? true) && Boolean(topicId),
  });

  return {
    ...query,
    data: query.data && 'explanation' in query.data ? query.data.explanation : null,
  };
};

// ============================================================================
// Study Hook
// ============================================================================

/**
 * Inductive study for a chapter, localized to `language` with English fallback.
 *
 * Fetches the DB-backed study from the backend (which serves the translation
 * for `language` when one exists, English otherwise). On any network/API
 * failure — or for a chapter the backend doesn't have — it falls back to the
 * bundled `@versemate/studies` content, so the Study tab keeps working offline
 * with exactly the content that shipped before the DB migration.
 */
/** How long the Study tab waits for the server before showing the bundled study. */
const STUDY_NETWORK_DEADLINE_MS = 2500;
/** How long a bundled fallback is trusted before the server is asked again. */
const STUDY_FALLBACK_STALE_MS = 60 * 1000;

/**
 * Results that came from the bundled fallback rather than the server. They are
 * kept only briefly (see staleTime below), so one slow response on a working
 * connection does not pin the bundled — and language-unaware — study for the
 * whole session.
 */
const studyFallbacks = new WeakSet<object>();

/**
 * The one definition of a chapter-study query, shared by `useStudy` and
 * `useStudies` so a chapter fetched either way lands in the same cache entry.
 */
function studyQueryOptions(bookId: number, chapter: number, language?: string) {
  return queryOptions({
    queryKey: ['study', bookId, chapter, language ?? 'en-US'],
    enabled: bookId > 0 && chapter > 0,
    staleTime: (query) => {
      const data = query.state.data;
      return data && studyFallbacks.has(data as object)
        ? STUDY_FALLBACK_STALE_MS
        : Number.POSITIVE_INFINITY;
    },
    // Run offline so the bundled `@versemate/studies` fallback in queryFn
    // executes when there's no network; default 'online' mode would pause the
    // query and hang the Study tab offline (same class as the commentary bug,
    // surfaced after the DB-backed study migration #343).
    networkMode: 'always',
    queryFn: async (): Promise<InductiveStudy | null> => {
      const baseUrl = resolveApiBaseUrl();
      try {
        const accessToken = await getAccessToken();
        const headers: HeadersInit = {};
        if (accessToken) {
          headers.Authorization = `Bearer ${accessToken}`;
        }
        const qs = language ? `?lang=${encodeURIComponent(language)}` : '';
        // A deadline, then the bundled study. Without one this only fell back
        // when the request FAILED — and on a slow connection (plane Wi-Fi,
        // where NetInfo still says online) it doesn't fail, it hangs, so the
        // Study tab sat on a spinner with the study already in the app.
        // The deadline covers the BODY too: on a slow link the headers can
        // arrive in time and the JSON never finish, which is the same hang.
        const controller = new AbortController();
        const deadline = setTimeout(() => controller.abort(), STUDY_NETWORK_DEADLINE_MS);
        try {
          const response = await fetch(`${baseUrl}/bible/study/${bookId}/${chapter}${qs}`, {
            method: 'GET',
            headers,
            signal: controller.signal,
          });
          if (response.ok) {
            const data = (await response.json()) as {
              study?: { content?: InductiveStudy } | null;
            };
            if (data?.study?.content) return data.study.content;
          }
        } finally {
          clearTimeout(deadline);
        }
      } catch {
        // network/offline/deadline → bundled fallback below
      }
      const fallback = (await getStudyFor(bookId, chapter)) ?? null;
      if (fallback) studyFallbacks.add(fallback);
      return fallback;
    },
  });
}

export function useStudy(bookId: number, chapter: number, language?: string) {
  return useQuery(studyQueryOptions(bookId, chapter, language));
}

/**
 * Several chapter studies at once — one per Gospel account of a Jesus event,
 * where hooks cannot run in a loop. Same queries, same cache, as `useStudy`.
 */
export function useStudies(chapters: { bookId: number; chapter: number }[], language?: string) {
  return useQueries({
    queries: chapters.map(({ bookId, chapter }) => studyQueryOptions(bookId, chapter, language)),
    // Combined results are memoised by TanStack, so `data` keeps its identity
    // until a study actually changes — safe to depend on in a useMemo.
    combine: (results) => ({
      pending: results.some((r) => r.isPending),
      data: results.map((r) => r.data ?? null),
    }),
  });
}

/**
 * Inductive-study UI chrome labels for the given language.
 *
 * Two-tier: the bundled `getStudyLabels` map (en/ro/es) is the synchronous
 * default/offline fallback; the DB-backed `/bible/study-labels` row (any
 * enabled language) is fetched and merged OVER it. A language with no row — or
 * a key the row omits — degrades to English per-key, and new languages go live
 * with no app release. Keyed by base ISO so every chapter + sub-renderer shares
 * one cached fetch.
 */
export function useStudyLabels(language?: string): StudyLabels {
  const base = (language ?? 'en').toLowerCase().split('-')[0];
  const query = useQuery({
    queryKey: ['study-labels', base],
    staleTime: Number.POSITIVE_INFINITY,
    // Offline-safe: default 'online' mode would pause this and strand the
    // Study-tab labels; the bundled getStudyLabels() below is the fallback.
    networkMode: 'always',
    queryFn: async (): Promise<Partial<StudyLabels> | null> => {
      const baseUrl = resolveApiBaseUrl();
      try {
        const accessToken = await getAccessToken();
        const headers: HeadersInit = {};
        if (accessToken) {
          headers.Authorization = `Bearer ${accessToken}`;
        }
        const response = await fetch(
          `${baseUrl}/bible/study-labels?lang=${encodeURIComponent(language ?? 'en')}`,
          { method: 'GET', headers }
        );
        if (response.ok) {
          const data = (await response.json()) as {
            labels?: Record<string, string> | null;
          };
          return (data?.labels as Partial<StudyLabels> | undefined) ?? null;
        }
      } catch {
        // network/offline → bundled fallback below
      }
      return null;
    },
  });
  return { ...getStudyLabels(language), ...(query.data ?? {}) };
}

// ============================================================================
// Recently Viewed Books Hooks
// ============================================================================

/**
 * Get user's recently viewed books
 */
export function getUserRecentlyViewedBooksOptions() {
  return {
    queryKey: ['user', 'recently-viewed-books'],
    queryFn: async () => {
      const baseUrl = resolveApiBaseUrl();

      // Get access token from storage for authentication
      const accessToken = await getAccessToken();

      const headers: HeadersInit = {};
      if (accessToken) {
        headers.Authorization = `Bearer ${accessToken}`;
      }

      const response = await fetch(`${baseUrl}/user/recently-viewed-books`, {
        method: 'GET',
        headers,
      });
      if (!response.ok) {
        throw new Error('Failed to fetch recently viewed books');
      }
      return response.json();
    },
  };
}

/**
 * Sync recently viewed books with backend
 */
export function postUserRecentlyViewedBooksSyncMutation() {
  return {
    mutationFn: async ({ body }: { body: { books: { bookId: string; timestamp: number }[] } }) => {
      const baseUrl = resolveApiBaseUrl();

      // Get access token from storage for authentication
      const accessToken = await getAccessToken();

      const headers: HeadersInit = { 'Content-Type': 'application/json' };
      if (accessToken) {
        headers.Authorization = `Bearer ${accessToken}`;
      }

      const response = await fetch(`${baseUrl}/user/recently-viewed-books/sync`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        throw new Error('Failed to sync recently viewed books');
      }
      return response.json();
    },
  };
}
