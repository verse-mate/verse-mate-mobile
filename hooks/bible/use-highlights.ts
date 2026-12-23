/**
 * useHighlights Hook
 *
 * Manages highlight state with optimistic UI updates and API synchronization.
 * Provides methods to add, update color, delete, and fetch highlights for Bible verses.
 *
 * @example
 * ```tsx
 * const {
 *   allHighlights,
 *   chapterHighlights,
 *   isHighlighted,
 *   addHighlight,
 *   updateHighlightColor,
 *   deleteHighlight,
 *   isFetchingHighlights,
 *   isAddingHighlight,
 *   isUpdatingHighlight,
 *   isDeletingHighlight
 * } = useHighlights({ bookId: 1, chapterNumber: 1 });
 *
 * // Check if verse range is highlighted
 * const highlighted = isHighlighted(1, 1, 0, 50);
 *
 * // Add highlight with optimistic update
 * await addHighlight({
 *   bookId: 1,
 *   chapterNumber: 1,
 *   startVerse: 1,
 *   endVerse: 2,
 *   color: 'yellow',
 *   startChar: 0,
 *   endChar: 100,
 *   selectedText: 'In the beginning...'
 * });
 *
 * // Update highlight color with optimistic update
 * await updateHighlightColor(highlightId, 'green');
 *
 * // Delete highlight with optimistic update
 * await deleteHighlight(highlightId);
 * ```
 *
 * @see Spec: .agent-os/specs/2025-11-06-highlight-feature/spec.md
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import type { HighlightColor } from '@/constants/highlight-colors';
import { useAuth } from '@/contexts/AuthContext';
import { useOfflineContext } from '@/contexts/OfflineContext';
import { useToast } from '@/contexts/ToastContext';
import { AnalyticsEvent, analytics } from '@/lib/analytics';
import {
  addLocalHighlight,
  addSyncAction,
  deleteLocalHighlight,
  dropQueuedSyncChanges,
  getLocalAllHighlights,
  getLocalHighlights,
  updateLocalHighlightColor,
  whenSyncQueueIdle,
} from '@/services/offline';
import type { OfflineHighlight } from '@/services/offline/types';
import { currentUserDataEpoch, StaleUserDataWriteError } from '@/services/offline/user-data-epoch';
import {
  deleteBibleHighlightByHighlightIdMutation,
  getBibleHighlightsByUserIdByBookIdByChapterNumberOptions,
  getBibleHighlightsByUserIdByBookIdByChapterNumberQueryKey,
  getBibleHighlightsByUserIdOptions,
  getBibleHighlightsByUserIdQueryKey,
  postBibleHighlightAddMutation,
  putBibleHighlightByHighlightIdMutation,
} from '@/src/api/generated/@tanstack/react-query.gen';
import type {
  DeleteBibleHighlightByHighlightIdData,
  GetBibleHighlightsByUserIdByBookIdByChapterNumberResponse,
  GetBibleHighlightsByUserIdResponse,
  PutBibleHighlightByHighlightIdData,
} from '@/src/api/generated/types.gen';
import { isWritingOffline, markSavedOffline, newLocalId, wasSavedOffline } from './offline-write';

/**
 * Highlight item type from API response
 */
export type Highlight = GetBibleHighlightsByUserIdResponse['highlights'][number];

/**
 * Re-export HighlightColor type for convenience
 */
export type { HighlightColor };

/**
 * Parameters for adding a new highlight
 */
export interface AddHighlightParams {
  bookId: number;
  chapterNumber: number;
  startVerse: number;
  endVerse: number;
  color: HighlightColor;
  startChar?: number;
  endChar?: number;
  selectedText?: string;
}

/**
 * Hook options for chapter-specific queries
 */
export interface UseHighlightsOptions {
  bookId?: number;
  chapterNumber?: number;
  withWords?: boolean;
}

/**
 * Return type for useHighlights hook
 */
export interface UseHighlightsResult {
  /** Array of all user highlights (fetched when no chapter specified) */
  allHighlights: Highlight[];
  /** Array of chapter-specific highlights (fetched when chapter specified) */
  chapterHighlights: Highlight[];
  /** Whether highlights are being fetched from API */
  isFetchingHighlights: boolean;
  /** Whether a highlight is being added */
  isAddingHighlight: boolean;
  /** Whether a highlight is being updated */
  isUpdatingHighlight: boolean;
  /** Whether a highlight is being deleted */
  isDeletingHighlight: boolean;
  /** Check if a verse range has a highlight */
  isHighlighted: (
    startVerse: number,
    endVerse: number,
    startChar?: number,
    endChar?: number
  ) => boolean;
  /** Add a highlight with optimistic update */
  addHighlight: (params: AddHighlightParams) => Promise<void>;
  /**
   * Save many highlights, across chapters ("Highlight all"). Online only; resolves to how many
   * the server kept.
   */
  addHighlights: (list: AddHighlightParams[]) => Promise<number>;
  /** Update highlight color with optimistic update */
  updateHighlightColor: (highlightId: number, color: HighlightColor) => Promise<void>;
  /** Delete highlight with optimistic update */
  deleteHighlight: (highlightId: number) => Promise<void>;
  /**
   * Delete many highlights, across chapters ("Remove all in John"). Online only; resolves to how
   * many were removed.
   */
  deleteHighlights: (highlightIds: number[]) => Promise<number>;
  /** Every highlight of the signed-in user, from the server (cached), for book-wide actions. */
  loadAllHighlights: () => Promise<Highlight[]>;
  /** Manually refetch highlights from API */
  refetchHighlights: () => Promise<void>;
}

/**
 * Hook to manage highlight state with optimistic updates
 *
 * Features:
 * - Fetches highlights from API on mount
 * - Supports both all-highlights and chapter-specific queries
 * - Optimistic UI updates for instant feedback
 * - Automatic rollback on API failure (especially overlap errors)
 * - Authentication checks before API calls
 * - Loading states for all operations
 *
 * @param options - Optional chapter filter (bookId, chapterNumber)
 * @returns {UseHighlightsResult} Highlight state and methods
 */

function mapOfflineHighlights(offlineHighlights: OfflineHighlight[]): Highlight[] {
  return offlineHighlights.map((h) => ({
    highlight_id: h.highlight_id,
    user_id: '',
    chapter_id: 0,
    book_id: h.book_id,
    chapter_number: h.chapter_number,
    start_verse: h.start_verse,
    end_verse: h.end_verse,
    color: h.color as Highlight['color'],
    start_char: h.start_char,
    end_char: h.end_char,
    selected_text: null,
    created_at: h.updated_at,
    updated_at: h.updated_at,
  }));
}

function withServerWords(local: Highlight[], server: Highlight[] | undefined): Highlight[] {
  if (!server?.length) return local;
  const byId = new Map(server.map((h) => [h.highlight_id, h]));
  return local.map((h) => {
    const saved = byId.get(h.highlight_id);
    return saved ? { ...h, selected_text: saved.selected_text, created_at: saved.created_at } : h;
  });
}

export function useHighlights(options?: UseHighlightsOptions): UseHighlightsResult {
  const { user, isAuthenticated, isLoading: isAuthLoading } = useAuth();
  const { isUserDataSynced, isOnline } = useOfflineContext();
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const { bookId, chapterNumber, withWords = false } = options || {};
  const isDeviceOffline = !isOnline;

  // Determine which query to use based on options
  const fetchAllHighlights = !bookId || !chapterNumber;

  // Query options for all highlights
  const allHighlightsQueryOptions = useMemo(
    () => ({
      path: { user_id: user?.id || '' },
    }),
    [user?.id]
  );

  // Query options for chapter-specific highlights
  const chapterHighlightsQueryOptions = useMemo(
    () => ({
      path: {
        user_id: user?.id || '',
        book_id: bookId || 0,
        chapter_number: chapterNumber || 0,
      },
    }),
    [user?.id, bookId, chapterNumber]
  );

  // Query key for all highlights
  const allHighlightsQueryKey = useMemo(
    () => getBibleHighlightsByUserIdQueryKey(allHighlightsQueryOptions),
    [allHighlightsQueryOptions]
  );

  // Query key for chapter-specific highlights
  const chapterHighlightsQueryKey = useMemo(
    () => getBibleHighlightsByUserIdByBookIdByChapterNumberQueryKey(chapterHighlightsQueryOptions),
    [chapterHighlightsQueryOptions]
  );

  // Fetch all highlights (disabled in offline mode)
  const {
    data: allHighlightsData,
    isFetching: isAllFetching,
    refetch: refetchAll,
  } = useQuery({
    ...getBibleHighlightsByUserIdOptions(allHighlightsQueryOptions),
    enabled:
      isAuthenticated &&
      !!user?.id &&
      fetchAllHighlights &&
      !isDeviceOffline &&
      (!isUserDataSynced || withWords),
    staleTime: 1000 * 60 * 5,
  });

  // Fetch chapter-specific highlights (disabled in offline mode)
  const {
    data: chapterHighlightsData,
    isFetching: isChapterFetching,
    refetch: refetchChapter,
  } = useQuery({
    ...getBibleHighlightsByUserIdByBookIdByChapterNumberOptions(chapterHighlightsQueryOptions),
    enabled:
      isAuthenticated &&
      !!user?.id &&
      !fetchAllHighlights &&
      !!bookId &&
      !!chapterNumber &&
      !isDeviceOffline &&
      !isUserDataSynced,
    staleTime: 1000 * 60 * 5, // 5 minutes
  });

  // Fetch highlights from local storage when offline or fallback
  const { data: localAllHighlights, isFetching: isLocalAllFetching } = useQuery({
    queryKey: ['local-all-highlights-offline-fallback'],
    networkMode: 'always',
    queryFn: () => getLocalAllHighlights(),
    enabled: (isDeviceOffline || isUserDataSynced) && fetchAllHighlights,
    staleTime: Number.POSITIVE_INFINITY,
  });

  const { data: localChapterHighlights, isFetching: isLocalChapterFetching } = useQuery({
    queryKey: ['local-chapter-highlights-offline-fallback', bookId, chapterNumber],
    networkMode: 'always',
    queryFn: () => getLocalHighlights(bookId, chapterNumber),
    enabled:
      (isDeviceOffline || isUserDataSynced) && !fetchAllHighlights && !!bookId && !!chapterNumber,
    staleTime: Number.POSITIVE_INFINITY,
  });

  // Extract highlights arrays from responses (offline or remote)
  // When user data is synced locally, the remote query is disabled, so we must
  // read from the local cache regardless of network state.
  const allHighlights = useMemo(() => {
    if ((isDeviceOffline || isUserDataSynced) && localAllHighlights) {
      if (withWords && !isDeviceOffline && !allHighlightsData && isAllFetching) return [];
      return withServerWords(
        mapOfflineHighlights(localAllHighlights),
        allHighlightsData?.highlights
      );
    }
    return allHighlightsData?.highlights || [];
  }, [
    isDeviceOffline,
    isUserDataSynced,
    localAllHighlights,
    allHighlightsData,
    withWords,
    isAllFetching,
  ]);

  const chapterHighlights = useMemo(() => {
    if ((isDeviceOffline || isUserDataSynced) && localChapterHighlights) {
      return mapOfflineHighlights(localChapterHighlights);
    }
    return chapterHighlightsData?.highlights || [];
  }, [isDeviceOffline, isUserDataSynced, localChapterHighlights, chapterHighlightsData]);

  // Add highlight mutation
  const addMutation = useMutation({
    ...postBibleHighlightAddMutation(),
    networkMode: 'always',
    mutationFn: async (variables) => {
      const epoch = currentUserDataEpoch();
      if (isWritingOffline(isOnline)) {
        markSavedOffline(variables);
        if (!variables.body) throw new Error('Missing body');
        const { book_id, chapter_number, start_verse, end_verse, color, start_char, end_char } =
          variables.body;

        const tempId = newLocalId();
        const highlight = {
          highlight_id: tempId,
          book_id,
          chapter_number,
          start_verse,
          end_verse,
          color: color || 'yellow',
          start_char: start_char ?? null,
          end_char: end_char ?? null,
          updated_at: new Date().toISOString(),
        };

        await addLocalHighlight(highlight, epoch);
        try {
          await addSyncAction('HIGHLIGHT', 'CREATE', variables.body, tempId, epoch);
        } catch (error) {
          await deleteLocalHighlight(tempId).catch(console.warn);
          throw error;
        }

        return {
          success: true,
          highlight: {
            ...highlight,
            created_at: highlight.updated_at,
            user_id: user?.id || '',
            chapter_id: book_id * 1000 + chapter_number,
            selected_text: variables.body.selected_text || null,
          },
        };
      }
      const fn = postBibleHighlightAddMutation().mutationFn;
      if (!fn) throw new Error('Mutation function missing');

      // biome-ignore lint/suspicious/noExplicitAny: context required by type
      const result = await fn(variables, undefined as any);
      // The backend refuses a highlight with HTTP 200 and `success: false` (an overlap, an invalid
      // range). Returning that as success left the optimistic highlight on screen until the next
      // refetch silently removed it — "not saved properly sometimes". It is a failure: throw, so
      // onError rolls back and says so.
      const refused = result as { success?: boolean; error?: string } | undefined;
      if (refused && refused.success === false) {
        throw new Error(refused.error || 'Highlight was not saved');
      }
      return result;
    },
    onMutate: async (variables) => {
      // Cancel any outgoing refetches
      await queryClient.cancelQueries({ queryKey: allHighlightsQueryKey });
      await queryClient.cancelQueries({ queryKey: chapterHighlightsQueryKey });

      // Snapshot previous value for rollback
      const previousAllHighlights =
        queryClient.getQueryData<GetBibleHighlightsByUserIdResponse>(allHighlightsQueryKey);
      const previousChapterHighlights =
        queryClient.getQueryData<GetBibleHighlightsByUserIdByBookIdByChapterNumberResponse>(
          chapterHighlightsQueryKey
        );

      // Optimistically update to the new value
      let optimisticId: number | null = null;
      if (variables.body) {
        const {
          book_id,
          chapter_number,
          start_verse,
          end_verse,
          color,
          start_char,
          end_char,
          selected_text,
        } = variables.body;

        // Create optimistic highlight (highlight_id will be set by server)
        optimisticId = Date.now();
        const optimisticHighlight: Highlight = {
          highlight_id: optimisticId, // Temporary ID
          user_id: variables.body.user_id,
          chapter_id: book_id * 1000 + chapter_number, // Approximate chapter_id
          book_id,
          chapter_number,
          start_verse,
          end_verse,
          color: color || 'yellow',
          start_char: start_char ?? null,
          end_char: end_char ?? null,
          selected_text: selected_text ?? null,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };

        // Update all highlights cache if fetching all
        if (previousAllHighlights && fetchAllHighlights) {
          queryClient.setQueryData<GetBibleHighlightsByUserIdResponse>(allHighlightsQueryKey, {
            highlights: [...previousAllHighlights.highlights, optimisticHighlight],
          });
        }

        // Update chapter highlights cache if fetching chapter
        if (
          previousChapterHighlights &&
          !fetchAllHighlights &&
          bookId === book_id &&
          chapterNumber === chapter_number
        ) {
          queryClient.setQueryData<GetBibleHighlightsByUserIdByBookIdByChapterNumberResponse>(
            chapterHighlightsQueryKey,
            {
              highlights: [...previousChapterHighlights.highlights, optimisticHighlight],
            }
          );
        }
      }

      // Return context for rollback
      return {
        previousAllHighlights,
        previousChapterHighlights,
        optimisticId,
        epoch: currentUserDataEpoch(),
      };
    },
    onError: (error, _variables, context) => {
      // Rollback to previous state on error (especially overlap errors)
      if (context?.previousAllHighlights) {
        queryClient.setQueryData(allHighlightsQueryKey, context.previousAllHighlights);
      }
      if (context?.previousChapterHighlights) {
        queryClient.setQueryData(chapterHighlightsQueryKey, context.previousChapterHighlights);
      }
      console.error('Failed to add highlight:', error);
      if (!(error instanceof StaleUserDataWriteError))
        showToast('Failed to save highlight. Please try again.', { kind: 'error' });

      // Re-throw error for component to handle (especially overlap errors)
      throw error;
    },
    onSuccess: async (data, variables, context) => {
      // Highlights the server folded into this one (an overlapping word-level highlight is merged
      // into the new one). Gone on the server, so gone here too.
      const mergedIds = new Set<number>(
        ((data as { merged_highlight_ids?: number[] })?.merged_highlight_ids ?? []).filter(
          (id): id is number => typeof id === 'number'
        )
      );
      // Replace the optimistic entry BY ITS ID. Matching on start/end verse (what this did) also
      // replaced every other highlight in that verse range with the new one, so two word-level
      // highlights in one verse showed as one until a refetch.
      const isReplaced = (h: Highlight) =>
        h.highlight_id === context?.optimisticId || mergedIds.has(h.highlight_id);
      try {
        // Track analytics: HIGHLIGHT_CREATED event
        if (variables.body) {
          analytics.track(AnalyticsEvent.HIGHLIGHT_CREATED, {
            bookId: variables.body.book_id,
            chapterNumber: variables.body.chapter_number,
            color: variables.body.color || 'yellow',
          });
        }

        // Update caches with server-confirmed highlight data (replaces optimistic entry)
        const serverHighlight = (data as { highlight?: Highlight })?.highlight;
        if (serverHighlight) {
          // Update all-highlights cache if it exists
          const allCache =
            queryClient.getQueryData<GetBibleHighlightsByUserIdResponse>(allHighlightsQueryKey);
          if (allCache) {
            queryClient.setQueryData<GetBibleHighlightsByUserIdResponse>(allHighlightsQueryKey, {
              highlights: [
                ...allCache.highlights.filter(
                  (h) => !isReplaced(h) && h.highlight_id !== serverHighlight.highlight_id
                ),
                serverHighlight,
              ],
            });
          }

          // Update chapter cache with server data — replace the optimistic entry
          if (!fetchAllHighlights) {
            const chapterCache =
              queryClient.getQueryData<GetBibleHighlightsByUserIdByBookIdByChapterNumberResponse>(
                chapterHighlightsQueryKey
              );
            if (chapterCache) {
              queryClient.setQueryData<GetBibleHighlightsByUserIdByBookIdByChapterNumberResponse>(
                chapterHighlightsQueryKey,
                {
                  highlights: [
                    ...chapterCache.highlights.filter(
                      (h) => !isReplaced(h) && h.highlight_id !== serverHighlight.highlight_id
                    ),
                    serverHighlight,
                  ],
                }
              );
            }
          }
        }
      } finally {
        // When online + isUserDataSynced=true (the default once initial
        // sync is done), the UI reads from localChapterHighlights, not
        // from the remote query cache the optimistic update wrote to.
        // We MUST persist the server-confirmed highlight into local
        // SQLite and invalidate the local-fallback query so the reader
        // sees the new row. Without this the modal closes, the API
        // call succeeds, and the user observes nothing — regression
        // introduced by PR #268 (read local data when synced).
        const serverHighlightForLocal = (data as { highlight?: Highlight })?.highlight;
        if (!wasSavedOffline(variables) && serverHighlightForLocal) {
          try {
            await addLocalHighlight(
              {
                highlight_id: serverHighlightForLocal.highlight_id,
                book_id: serverHighlightForLocal.book_id,
                chapter_number: serverHighlightForLocal.chapter_number,
                start_verse: serverHighlightForLocal.start_verse,
                end_verse: serverHighlightForLocal.end_verse,
                color: serverHighlightForLocal.color,
                start_char: (serverHighlightForLocal.start_char as number | null) ?? null,
                end_char: (serverHighlightForLocal.end_char as number | null) ?? null,
                updated_at: serverHighlightForLocal.created_at ?? new Date().toISOString(),
              },
              context?.epoch
            );
          } catch (e) {
            console.warn('[highlights] local mirror after add failed:', e);
          }
          for (const id of mergedIds) {
            try {
              await deleteLocalHighlight(id, context?.epoch);
            } catch (e) {
              console.warn('[highlights] local delete of merged highlight failed:', e);
            }
          }
        }
        queryClient.invalidateQueries({ queryKey: ['local-all-highlights-offline-fallback'] });
        queryClient.invalidateQueries({
          queryKey: ['local-chapter-highlights-offline-fallback'],
        });
      }
    },
  });

  // Update highlight color mutation
  const updateMutation = useMutation({
    ...putBibleHighlightByHighlightIdMutation(),
    networkMode: 'always',
    mutationFn: async (variables) => {
      const epoch = currentUserDataEpoch();
      if (isWritingOffline(isOnline)) {
        markSavedOffline(variables);
        if (!variables.body || !variables.path) throw new Error('Missing body/path');
        const { highlight_id } = variables.path;
        const { color } = variables.body;

        await updateLocalHighlightColor(highlight_id, color || 'yellow', epoch);
        await addSyncAction(
          'HIGHLIGHT',
          'UPDATE',
          { ...variables.body, highlight_id },
          undefined,
          epoch
        );

        return {
          success: true,
          highlight: {
            highlight_id,
            color: color || 'yellow',
            updated_at: new Date().toISOString(),
            // Mock other required fields
            user_id: user?.id || '',
            chapter_id: 0,
            book_id: 0,
            chapter_number: 0,
            start_verse: 0,
            end_verse: 0,
            start_char: null,
            end_char: null,
            selected_text: null,
            created_at: new Date().toISOString(),
          },
        };
      }
      const fn = putBibleHighlightByHighlightIdMutation().mutationFn;
      if (!fn) throw new Error('Mutation function missing');

      await whenSyncQueueIdle();
      // biome-ignore lint/suspicious/noExplicitAny: context required by type
      const response = await fn(variables, undefined as any);
      if (variables.path)
        await dropQueuedSyncChanges('HIGHLIGHT', 'UPDATE', variables.path).catch(console.warn);
      return response;
    },
    onMutate: async (variables) => {
      // Cancel any outgoing refetches
      await queryClient.cancelQueries({ queryKey: allHighlightsQueryKey });
      await queryClient.cancelQueries({ queryKey: chapterHighlightsQueryKey });

      // Snapshot previous value for rollback
      const previousAllHighlights =
        queryClient.getQueryData<GetBibleHighlightsByUserIdResponse>(allHighlightsQueryKey);
      const previousChapterHighlights =
        queryClient.getQueryData<GetBibleHighlightsByUserIdByBookIdByChapterNumberResponse>(
          chapterHighlightsQueryKey
        );

      // Optimistically update color
      if (variables.body && variables.path) {
        const { highlight_id } = variables.path;
        const { color } = variables.body;

        // Update all highlights cache
        if (previousAllHighlights) {
          queryClient.setQueryData<GetBibleHighlightsByUserIdResponse>(allHighlightsQueryKey, {
            highlights: previousAllHighlights.highlights.map((h) =>
              h.highlight_id === highlight_id
                ? { ...h, color, updated_at: new Date().toISOString() }
                : h
            ),
          });
        }

        // Update chapter highlights cache
        if (previousChapterHighlights) {
          queryClient.setQueryData<GetBibleHighlightsByUserIdByBookIdByChapterNumberResponse>(
            chapterHighlightsQueryKey,
            {
              highlights: previousChapterHighlights.highlights.map((h) =>
                h.highlight_id === highlight_id
                  ? { ...h, color, updated_at: new Date().toISOString() }
                  : h
              ),
            }
          );
        }
      }

      // Return context for rollback
      return { previousAllHighlights, previousChapterHighlights, epoch: currentUserDataEpoch() };
    },
    onError: (error, _variables, context) => {
      // Rollback to previous state on error
      if (context?.previousAllHighlights) {
        queryClient.setQueryData(allHighlightsQueryKey, context.previousAllHighlights);
      }
      if (context?.previousChapterHighlights) {
        queryClient.setQueryData(chapterHighlightsQueryKey, context.previousChapterHighlights);
      }
      console.error('Failed to update highlight color:', error);
      if (!(error instanceof StaleUserDataWriteError))
        showToast('Failed to update highlight. Please try again.', { kind: 'error' });
    },
    onSuccess: async (_data, variables, context) => {
      try {
        // Track analytics: HIGHLIGHT_EDITED event
        if (variables.body && variables.path) {
          analytics.track(AnalyticsEvent.HIGHLIGHT_EDITED, {
            highlightId: variables.path.highlight_id,
            color: variables.body.color || 'yellow',
          });
        }
      } finally {
        // See addMutation's onSuccess — online + locally-synced UI
        // reads from local SQLite, so mirror the color change there
        // and invalidate the local-fallback query.
        if (!wasSavedOffline(variables) && variables.path && variables.body) {
          try {
            await updateLocalHighlightColor(
              variables.path.highlight_id,
              variables.body.color || 'yellow',
              context?.epoch
            );
          } catch (e) {
            console.warn('[highlights] local mirror after color update failed:', e);
          }
        }
        queryClient.invalidateQueries({ queryKey: ['local-all-highlights-offline-fallback'] });
        queryClient.invalidateQueries({
          queryKey: ['local-chapter-highlights-offline-fallback'],
        });
      }
    },
  });

  // Delete highlight mutation
  const deleteMutation = useMutation({
    ...deleteBibleHighlightByHighlightIdMutation(),
    networkMode: 'always',
    mutationFn: async (variables) => {
      const epoch = currentUserDataEpoch();
      if (isWritingOffline(isOnline)) {
        markSavedOffline(variables);
        if (!variables.path) throw new Error('Missing path');
        const { highlight_id } = variables.path;

        await addSyncAction('HIGHLIGHT', 'DELETE', variables.path, undefined, epoch);
        await deleteLocalHighlight(highlight_id, epoch);

        return { success: true };
      }
      const fn = deleteBibleHighlightByHighlightIdMutation().mutationFn;
      if (!fn) throw new Error('Mutation function missing');

      await whenSyncQueueIdle();
      // biome-ignore lint/suspicious/noExplicitAny: context required by type
      const response = await fn(variables, undefined as any);
      if (variables.path)
        await dropQueuedSyncChanges('HIGHLIGHT', 'DELETE', variables.path).catch(console.warn);
      return response;
    },
    onMutate: async (variables) => {
      // Cancel any outgoing refetches
      await queryClient.cancelQueries({ queryKey: allHighlightsQueryKey });
      await queryClient.cancelQueries({ queryKey: chapterHighlightsQueryKey });

      // Snapshot previous value for rollback
      const previousAllHighlights =
        queryClient.getQueryData<GetBibleHighlightsByUserIdResponse>(allHighlightsQueryKey);
      const previousChapterHighlights =
        queryClient.getQueryData<GetBibleHighlightsByUserIdByBookIdByChapterNumberResponse>(
          chapterHighlightsQueryKey
        );

      // Optimistically remove highlight
      if (variables.path) {
        const { highlight_id } = variables.path;

        // Update all highlights cache
        if (previousAllHighlights) {
          queryClient.setQueryData<GetBibleHighlightsByUserIdResponse>(allHighlightsQueryKey, {
            highlights: previousAllHighlights.highlights.filter(
              (h) => h.highlight_id !== highlight_id
            ),
          });
        }

        // Update chapter highlights cache
        if (previousChapterHighlights) {
          queryClient.setQueryData<GetBibleHighlightsByUserIdByBookIdByChapterNumberResponse>(
            chapterHighlightsQueryKey,
            {
              highlights: previousChapterHighlights.highlights.filter(
                (h) => h.highlight_id !== highlight_id
              ),
            }
          );
        }
      }

      // Return context for rollback
      return { previousAllHighlights, previousChapterHighlights, epoch: currentUserDataEpoch() };
    },
    onError: (error, _variables, context) => {
      // Rollback to previous state on error
      if (context?.previousAllHighlights) {
        queryClient.setQueryData(allHighlightsQueryKey, context.previousAllHighlights);
      }
      if (context?.previousChapterHighlights) {
        queryClient.setQueryData(chapterHighlightsQueryKey, context.previousChapterHighlights);
      }
      console.error('Failed to delete highlight:', error);
      if (!(error instanceof StaleUserDataWriteError))
        showToast('Failed to remove highlight. Please try again.', { kind: 'error' });
    },
    onSuccess: async (_data, variables, context) => {
      try {
        // Track analytics: HIGHLIGHT_DELETED event
        if (variables.path) {
          analytics.track(AnalyticsEvent.HIGHLIGHT_DELETED, {
            highlightId: variables.path.highlight_id,
          });
        }
      } finally {
        // See addMutation's onSuccess for the rationale — the online
        // path must also remove from local SQLite + invalidate the
        // local-fallback query when isUserDataSynced reads from local.
        if (!wasSavedOffline(variables) && variables.path) {
          try {
            await deleteLocalHighlight(variables.path.highlight_id, context?.epoch);
          } catch (e) {
            console.warn('[highlights] local mirror after delete failed:', e);
          }
        }
        queryClient.invalidateQueries({ queryKey: ['local-all-highlights-offline-fallback'] });
        queryClient.invalidateQueries({
          queryKey: ['local-chapter-highlights-offline-fallback'],
        });
      }
    },
  });

  /**
   * Check if a verse range has a highlight
   */
  const isHighlighted = (
    startVerse: number,
    endVerse: number,
    startChar?: number,
    endChar?: number
  ): boolean => {
    const highlights = fetchAllHighlights ? allHighlights : chapterHighlights;

    return highlights.some((h) => {
      // Check verse range overlap
      const verseOverlap = h.start_verse <= endVerse && h.end_verse >= startVerse;

      if (!verseOverlap) return false;

      // If character positions are specified, only consider highlights with character positions
      if (startChar !== undefined && endChar !== undefined) {
        // If highlight doesn't have character positions, it doesn't match character-level query
        if (h.start_char === null || h.end_char === null) return false;

        // Check character overlap
        return (h.start_char as number) <= endChar && (h.end_char as number) >= startChar;
      }

      // For verse-level queries (no character positions), any verse overlap matches
      return true;
    });
  };

  /**
   * Add a highlight with optimistic update
   */
  const addHighlight = async (params: AddHighlightParams): Promise<void> => {
    // Check authentication
    if (!isAuthenticated || !user?.id) {
      console.error('User must be authenticated to add highlights');
      return;
    }

    await addMutation.mutateAsync({
      body: {
        user_id: user.id,
        book_id: params.bookId,
        chapter_number: params.chapterNumber,
        start_verse: params.startVerse,
        end_verse: params.endVerse,
        color: params.color,
        start_char: params.startChar,
        end_char: params.endChar,
        selected_text: params.selectedText,
      },
    });
  };

  /**
   * Save many highlights at once, for "Highlight all".
   *
   * Straight to the API, a few at a time, without the optimistic entries `addHighlight` makes:
   * those are keyed to this hook's chapter, and most of these highlights are in other chapters.
   * Each saved one is mirrored into the device copy the reader reads once user data is synced (and
   * the highlights the server merged into it are dropped there), then every highlight query
   * refetches. A refused or failed one is skipped, not fatal: the count says how many were kept.
   */
  const addHighlights = async (list: AddHighlightParams[]): Promise<number> => {
    if (!isAuthenticated || !user?.id) return 0;
    if (!isOnline) throw new Error('Highlight all needs a connection');
    const post = postBibleHighlightAddMutation().mutationFn;
    if (!post) throw new Error('Mutation function missing');
    const userId = user.id;
    const epoch = currentUserDataEpoch();

    let saved = 0;
    let next = 0;
    const worker = async () => {
      while (next < list.length && epoch === currentUserDataEpoch()) {
        const params = list[next++];
        try {
          const result = (await post(
            {
              body: {
                user_id: userId,
                book_id: params.bookId,
                chapter_number: params.chapterNumber,
                start_verse: params.startVerse,
                end_verse: params.endVerse,
                color: params.color,
                start_char: params.startChar,
                end_char: params.endChar,
                selected_text: params.selectedText,
              },
            },
            // biome-ignore lint/suspicious/noExplicitAny: context required by type
            undefined as any
          )) as {
            success?: boolean;
            highlight?: Highlight;
            merged_highlight_ids?: number[];
          };
          if (result?.success === false || !result?.highlight) continue;
          saved++;
          const h = result.highlight;
          try {
            await addLocalHighlight(
              {
                highlight_id: h.highlight_id,
                book_id: h.book_id,
                chapter_number: h.chapter_number,
                start_verse: h.start_verse,
                end_verse: h.end_verse,
                color: h.color,
                start_char: (h.start_char as number | null) ?? null,
                end_char: (h.end_char as number | null) ?? null,
                updated_at: h.created_at ?? new Date().toISOString(),
              },
              epoch
            );
            for (const id of result.merged_highlight_ids ?? []) {
              if (id !== h.highlight_id) await deleteLocalHighlight(id, epoch);
            }
          } catch (e) {
            console.warn('[highlights] local mirror after bulk add failed:', e);
          }
        } catch (e) {
          console.warn('[highlights] bulk add: one highlight failed:', e);
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(4, list.length) }, worker));
    if (epoch !== currentUserDataEpoch()) throw new StaleUserDataWriteError();

    await queryClient.invalidateQueries({
      predicate: (query) => {
        const head = query.queryKey[0] as { _id?: string } | string | undefined;
        const id = typeof head === 'string' ? head : head?._id;
        return typeof id === 'string' && /highlight/i.test(id);
      },
    });
    return saved;
  };

  /**
   * Delete many highlights at once, for "Remove all in John" and removing a Highlight all run.
   *
   * The counterpart of addHighlights: straight to the API, a few at a time, each removed from the
   * device copy as it goes, then every highlight query refetches once. A failed one is skipped and
   * not counted.
   */
  const deleteHighlights = async (highlightIds: number[]): Promise<number> => {
    if (!isAuthenticated || !user?.id) return 0;
    if (!isOnline) throw new Error('Removing highlights across a book needs a connection');
    const remove = deleteBibleHighlightByHighlightIdMutation().mutationFn;
    if (!remove) throw new Error('Mutation function missing');
    const epoch = currentUserDataEpoch();

    let removed = 0;
    let next = 0;
    const worker = async () => {
      while (next < highlightIds.length && epoch === currentUserDataEpoch()) {
        const highlightId = highlightIds[next++];
        try {
          // biome-ignore lint/suspicious/noExplicitAny: context required by type
          await remove({ path: { highlight_id: highlightId } }, undefined as any);
          removed++;
          try {
            await deleteLocalHighlight(highlightId, epoch);
          } catch (e) {
            console.warn('[highlights] local mirror after bulk delete failed:', e);
          }
        } catch (e) {
          console.warn('[highlights] bulk delete: one highlight failed:', e);
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(4, highlightIds.length) }, worker));
    if (epoch !== currentUserDataEpoch()) throw new StaleUserDataWriteError();

    await queryClient.invalidateQueries({
      predicate: (query) => {
        const head = query.queryKey[0] as { _id?: string } | string | undefined;
        const id = typeof head === 'string' ? head : head?._id;
        return typeof id === 'string' && /highlight/i.test(id);
      },
    });
    return removed;
  };

  const loadAllHighlights = async (): Promise<Highlight[]> => {
    if (!isAuthenticated || !user?.id) return [];
    const data = await queryClient.fetchQuery(
      getBibleHighlightsByUserIdOptions(allHighlightsQueryOptions)
    );
    return data?.highlights ?? [];
  };

  /**
   * Update highlight color with optimistic update
   */
  const updateHighlightColor = async (
    highlightId: number,
    color: HighlightColor
  ): Promise<void> => {
    // Check authentication
    if (!isAuthenticated || !user?.id) {
      console.error('User must be authenticated to update highlights');
      return;
    }

    // Call mutation
    await updateMutation.mutateAsync({
      path: {
        highlight_id: highlightId,
      },
      body: {
        user_id: user.id,
        color,
      },
    } as PutBibleHighlightByHighlightIdData);
  };

  /**
   * Delete highlight with optimistic update
   */
  const deleteHighlight = async (highlightId: number): Promise<void> => {
    // Check authentication
    if (!isAuthenticated || !user?.id) {
      console.error('User must be authenticated to delete highlights');
      return;
    }

    // Call mutation
    await deleteMutation.mutateAsync({
      path: {
        highlight_id: highlightId,
      },
    } as DeleteBibleHighlightByHighlightIdData);
  };

  /**
   * Manually refetch highlights from API
   */
  const refetchHighlights = async (): Promise<void> => {
    if (isAuthenticated && user?.id) {
      if (fetchAllHighlights) {
        await refetchAll();
      } else {
        await refetchChapter();
      }
    }
  };

  // Combine auth and query loading states
  const isFetchingHighlights =
    isAuthLoading ||
    (fetchAllHighlights
      ? isAllFetching || isLocalAllFetching
      : isChapterFetching || isLocalChapterFetching);

  return {
    allHighlights,
    chapterHighlights,
    isFetchingHighlights,
    isAddingHighlight: addMutation.isPending,
    isUpdatingHighlight: updateMutation.isPending,
    isDeletingHighlight: deleteMutation.isPending,
    isHighlighted,
    addHighlight,
    addHighlights,
    deleteHighlights,
    loadAllHighlights,
    updateHighlightColor,
    deleteHighlight,
    refetchHighlights,
  };
}
