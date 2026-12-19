/**
 * useNotes Hook
 *
 * Manages notes state with optimistic UI updates and API synchronization.
 * Provides methods to add, update, delete, and check notes for Bible chapters.
 *
 * @example
 * ```tsx
 * const {
 *   notes,
 *   isFetchingNotes,
 *   isAddingNote,
 *   isUpdatingNote,
 *   isDeletingNote,
 *   addNote,
 *   updateNote,
 *   deleteNote,
 *   getNotesByChapter,
 *   hasNotes,
 * } = useNotes();
 *
 * // Check if chapter has notes
 * const hasChapterNotes = hasNotes(1, 1); // Genesis 1
 *
 * // Get notes for specific chapter
 * const chapterNotes = getNotesByChapter(1, 1);
 *
 * // Add note with optimistic update
 * await addNote(1, 1, 'My note content');
 *
 * // Update note with optimistic update
 * await updateNote('note-id-123', 'Updated content');
 *
 * // Delete note with optimistic update
 * await deleteNote('note-id-123');
 * ```
 *
 * @see Spec: agent-os/specs/2025-11-05-notes-functionality/spec.md
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { getBookById } from '@/constants/bible-books';
import { useAuth } from '@/contexts/AuthContext';
import { useOfflineContext } from '@/contexts/OfflineContext';
import { useToast } from '@/contexts/ToastContext';
import { AnalyticsEvent, analytics } from '@/lib/analytics';
import { isNoteSaving, newSavingId } from '@/lib/notes/saving';
import {
  addLocalNote,
  addSyncAction,
  deleteLocalNote,
  dropQueuedSyncChanges,
  getLocalAllNotes,
  updateLocalNote,
  whenSyncQueueIdle,
} from '@/services/offline';
import { currentUserDataEpoch, StaleUserDataWriteError } from '@/services/offline/user-data-epoch';
import {
  deleteBibleBookNoteRemoveMutation,
  getBibleBookNotesByUserIdOptions,
  getBibleBookNotesByUserIdQueryKey,
  postBibleBookNoteAddMutation,
  putBibleBookNoteUpdateMutation,
} from '@/src/api/generated/@tanstack/react-query.gen';
import type {
  DeleteBibleBookNoteRemoveData,
  GetBibleBookNotesByUserIdResponse,
  PostBibleBookNoteAddData,
  PutBibleBookNoteUpdateData,
} from '@/src/api/generated/types.gen';
import type { Note } from '@/types/notes';
import { isWritingOffline, markSavedOffline, newLocalId, wasSavedOffline } from './offline-write';

const LOCAL_NOTES_KEY = ['local-notes-offline-fallback'];

const notCopiedToPhone = new WeakSet<object>();

/**
 * The add body with the verse a note is on. The backend takes `verse_number` (it resolves the
 * verse row itself) and returns it; the generated types predate both.
 */
type NoteAddBody = NonNullable<PostBibleBookNoteAddData['body']> & { verse_number?: number };

/** The verse a created note is on: the server's answer, else what was sent. */
function createdVerseNumber(note: unknown, body: NoteAddBody | undefined) {
  const fromServer = (note as { verse_number?: unknown } | undefined)?.verse_number;
  if (typeof fromServer === 'number') return fromServer;
  return typeof body?.verse_number === 'number' ? body.verse_number : null;
}

/**
 * Return type for useNotes hook
 */
export interface UseNotesResult {
  /** Array of all notes for the user */
  notes: Note[];
  /** Whether notes are being fetched from API */
  isFetchingNotes: boolean;
  /** Whether a note is being added */
  isAddingNote: boolean;
  /** Whether a note is being updated */
  isUpdatingNote: boolean;
  /** Whether a note is being deleted */
  isDeletingNote: boolean;
  /** Add a note with optimistic update, returns the created note */
  addNote: (
    bookId: number,
    chapterNumber: number,
    content: string,
    verseNumber?: number
  ) => Promise<Note | null>;
  /** Update a note with optimistic update */
  updateNote: (noteId: string, content: string) => Promise<void>;
  /** Delete a note with optimistic update */
  deleteNote: (noteId: string) => Promise<void>;
  /** Get notes filtered by chapter */
  getNotesByChapter: (bookId: number, chapterNumber: number) => Note[];
  /** Check if chapter has any notes */
  hasNotes: (bookId: number, chapterNumber: number) => boolean;
  /** Manually refetch notes from API */
  refetchNotes: () => Promise<void>;
}

/**
 * Hook to manage notes state with optimistic updates
 *
 * Features:
 * - Fetches notes from API on mount
 * - Optimistic UI updates for instant feedback
 * - Automatic rollback on API failure
 * - Authentication checks before API calls
 * - Loading states for all operations
 * - Helper functions for filtering and checking notes
 *
 * @returns {UseNotesResult} Notes state and methods
 */
export function useNotes(): UseNotesResult {
  const { user, isAuthenticated, isLoading: isAuthLoading } = useAuth();
  const { isUserDataSynced, isOnline } = useOfflineContext();
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const isDeviceOffline = !isOnline;

  // Create query options with user ID
  const queryOptions = useMemo(
    () => ({
      path: { user_id: user?.id || '' },
    }),
    [user?.id]
  );

  // Query key for notes (use generated query key function)
  const notesQueryKey = useMemo(
    () => getBibleBookNotesByUserIdQueryKey(queryOptions),
    [queryOptions]
  );

  // Fetch notes from API (disabled when offline)
  const {
    data: notesData,
    isFetching: isQueryFetching,
    refetch,
    dataUpdatedAt,
  } = useQuery({
    ...getBibleBookNotesByUserIdOptions(queryOptions),
    enabled: isAuthenticated && !!user?.id && !isDeviceOffline && !isUserDataSynced,
    staleTime: 1000 * 60 * 5, // 5 minutes
  });

  // Fetch notes from local storage when offline or just to have fallback
  const { data: localNotesData, isFetching: isLocalFetching } = useQuery({
    queryKey: LOCAL_NOTES_KEY,
    networkMode: 'always',
    queryFn: async () => {
      const localNotes = await getLocalAllNotes();
      return localNotes.map((n) => ({
        note_id: n.note_id,
        book_id: n.book_id,
        chapter_number: n.chapter_number,
        verse_number: n.verse_number,
        content: n.content,
        created_at: n.updated_at,
        updated_at: n.updated_at,
        book_name: getBookById(n.book_id)?.name ?? `Book ${n.book_id}`,
      }));
    },
    enabled: isDeviceOffline || isUserDataSynced, // Enable if offline OR if we have synced data (even if online, for speed?)
    // Actually, just fetch it if needed.
    staleTime: Number.POSITIVE_INFINITY,
  });

  // Extract notes array from response (offline or remote)
  // When user data is synced locally, the remote query is disabled, so we must
  // read from the local cache regardless of network state.
  const notes = useMemo(() => {
    if ((isDeviceOffline || isUserDataSynced) && localNotesData) {
      return localNotesData as Note[];
    }
    return notesData?.notes || [];
  }, [isDeviceOffline, isUserDataSynced, localNotesData, notesData]);

  // Add note mutation
  const addMutation = useMutation({
    ...postBibleBookNoteAddMutation(),
    networkMode: 'always',
    mutationFn: async (variables) => {
      const epoch = currentUserDataEpoch();
      if (isWritingOffline(isOnline)) {
        markSavedOffline(variables);
        if (!variables.body) throw new Error('Missing body');
        const { book_id, chapter_number, content } = variables.body;
        const tempId = `temp-${newLocalId()}`;
        const note = {
          note_id: tempId,
          book_id,
          chapter_number,
          verse_number: createdVerseNumber(undefined, variables.body as NoteAddBody),
          content,
          updated_at: new Date().toISOString(),
        };
        await addLocalNote(note, epoch);
        try {
          await addSyncAction('NOTE', 'CREATE', variables.body, tempId, epoch);
        } catch (error) {
          await deleteLocalNote(tempId).catch(console.warn);
          throw error;
        }
        return {
          success: true,
          note: {
            ...note,
            created_at: note.updated_at,
            verse_id: null,
            user_id: user?.id || '',
            chapter_id: book_id * 1000 + chapter_number,
          },
        };
      }
      const fn = postBibleBookNoteAddMutation().mutationFn;
      if (!fn) throw new Error('Mutation function missing');

      // biome-ignore lint/suspicious/noExplicitAny: context required by type
      const response = await fn(variables, undefined as any);

      // NOTES-1: When the user's data is synced locally, the remote notes
      // query is disabled (see line ~139) and the UI reads from the local
      // SQLite cache. A bare POST leaves that cache stale, so the standalone
      // notes screen never sees the new note until the next full sync.
      // Mirror the server-confirmed note into the local cache so consumers
      // that read from `localNotesData` reflect the add immediately.
      if (isUserDataSynced && response?.note && variables.body) {
        try {
          await addLocalNote(
            {
              note_id: response.note.note_id,
              book_id: variables.body.book_id,
              chapter_number: variables.body.chapter_number,
              verse_number: createdVerseNumber(response.note, variables.body as NoteAddBody),
              content: response.note.content,
              updated_at: response.note.updated_at,
            },
            epoch
          );
        } catch (err) {
          console.warn('[notes] failed to mirror new note into local cache', err);
          notCopiedToPhone.add(response);
        }
      }

      return response;
    },
    onMutate: async (variables) => {
      await queryClient.cancelQueries({ queryKey: notesQueryKey });
      await queryClient.cancelQueries({ queryKey: LOCAL_NOTES_KEY });

      const previousNotes =
        queryClient.getQueryData<GetBibleBookNotesByUserIdResponse>(notesQueryKey);
      const previousLocalNotes = queryClient.getQueryData<Note[]>(LOCAL_NOTES_KEY);

      const optimisticId = newSavingId();

      if (variables.body) {
        const { book_id, chapter_number, content } = variables.body;
        const optimisticNote: Note = {
          note_id: optimisticId,
          content,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          chapter_number,
          book_id,
          book_name: getBookById(book_id)?.name ?? `Book ${book_id}`,
          verse_number: createdVerseNumber(undefined, variables.body as NoteAddBody),
        };
        if (previousNotes) {
          queryClient.setQueryData<GetBibleBookNotesByUserIdResponse>(notesQueryKey, {
            notes: [optimisticNote, ...previousNotes.notes],
          });
        }
        if (previousLocalNotes && (isUserDataSynced || !isOnline)) {
          queryClient.setQueryData<Note[]>(LOCAL_NOTES_KEY, [
            optimisticNote,
            ...previousLocalNotes,
          ]);
        }
      }

      return { previousNotes, previousLocalNotes, optimisticId };
    },
    onError: (error, _variables, context) => {
      const optimisticId = context?.optimisticId;
      const withoutOptimistic = (note: Note) => note.note_id !== optimisticId;
      queryClient.setQueryData<GetBibleBookNotesByUserIdResponse>(notesQueryKey, (current) =>
        current ? { ...current, notes: current.notes.filter(withoutOptimistic) } : current
      );
      queryClient.setQueryData<Note[]>(LOCAL_NOTES_KEY, (current) =>
        current?.filter(withoutOptimistic)
      );
      console.error('Failed to add note:', error);
      if (!(error instanceof StaleUserDataWriteError))
        showToast('Failed to save note. Please try again.', { kind: 'error' });
    },
    onSuccess: (data, variables, context) => {
      // Track analytics: NOTE_CREATED event (never track note content)
      if (variables.body) {
        analytics.track(AnalyticsEvent.NOTE_CREATED, {
          bookId: variables.body.book_id,
          chapterNumber: variables.body.chapter_number,
        });
      }

      const savedNote = data?.note;
      const optimisticId = context?.optimisticId;
      if (savedNote && optimisticId) {
        const withSavedId = (note: Note): Note =>
          note.note_id === optimisticId
            ? {
                ...note,
                note_id: savedNote.note_id,
                content: savedNote.content,
                created_at: savedNote.created_at,
                updated_at: savedNote.updated_at,
              }
            : note;
        queryClient.setQueryData<GetBibleBookNotesByUserIdResponse>(notesQueryKey, (current) =>
          current ? { ...current, notes: current.notes.map(withSavedId) } : current
        );
        queryClient.setQueryData<Note[]>(LOCAL_NOTES_KEY, (current) => current?.map(withSavedId));
      }

      queryClient.invalidateQueries({ queryKey: notesQueryKey });
      if (!data || !notCopiedToPhone.has(data)) {
        queryClient.invalidateQueries({ queryKey: LOCAL_NOTES_KEY });
      }
    },
  });

  // Update note mutation
  const updateMutation = useMutation({
    ...putBibleBookNoteUpdateMutation(),
    networkMode: 'always',
    mutationFn: async (variables) => {
      const epoch = currentUserDataEpoch();
      if (isWritingOffline(isOnline)) {
        markSavedOffline(variables);
        if (!variables.body) throw new Error('Missing body');
        const { note_id, content } = variables.body;
        await updateLocalNote(note_id, content, epoch);
        await addSyncAction('NOTE', 'UPDATE', variables.body, undefined, epoch);
        return {
          success: true,
          note: {
            note_id,
            content,
            updated_at: new Date().toISOString(),
            created_at: new Date().toISOString(), // Mock
            user_id: user?.id || '', // Mock
            book_id: 0, // Mock
            chapter_number: 0, // Mock
          },
        };
      }
      const fn = putBibleBookNoteUpdateMutation().mutationFn;
      if (!fn) throw new Error('Mutation function missing');

      await whenSyncQueueIdle();
      // biome-ignore lint/suspicious/noExplicitAny: context required by type
      const response = await fn(variables, undefined as any);
      if (variables.body)
        await dropQueuedSyncChanges('NOTE', 'UPDATE', variables.body).catch(console.warn);
      return response;
    },
    onMutate: async (variables) => {
      // Cancel any outgoing refetches
      await queryClient.cancelQueries({ queryKey: notesQueryKey });

      // Snapshot previous value for rollback
      const previousNotes =
        queryClient.getQueryData<GetBibleBookNotesByUserIdResponse>(notesQueryKey);

      // Optimistically update to the new value
      if (previousNotes && variables.body) {
        const { note_id, content } = variables.body;

        queryClient.setQueryData<GetBibleBookNotesByUserIdResponse>(notesQueryKey, {
          notes: previousNotes.notes.map((note) =>
            note.note_id === note_id
              ? {
                  ...note,
                  content,
                  updated_at: new Date().toISOString(),
                }
              : note
          ),
        });
      }

      // Return context for rollback
      return { previousNotes, epoch: currentUserDataEpoch() };
    },
    onError: (error, _variables, context) => {
      // Rollback to previous state on error
      if (context?.previousNotes) {
        queryClient.setQueryData(notesQueryKey, context.previousNotes);
      }
      console.error('Failed to update note:', error);
      if (!(error instanceof StaleUserDataWriteError))
        showToast('Failed to update note. Please try again.', { kind: 'error' });
    },
    onSuccess: async (_data, variables, context) => {
      // Track analytics: NOTE_EDITED event (never track note content)
      if (variables.body) {
        analytics.track(AnalyticsEvent.NOTE_EDITED, {
          noteId: variables.body.note_id,
        });
      }

      // When isUserDataSynced=true the UI reads from local SQLite, not
      // from the remote notesQueryKey cache the optimistic update wrote
      // to. The online mutation path above only hits the server — the
      // local DB never received the new content. Invalidating the
      // local-fallback query re-runs getLocalAllNotes() which returns
      // STALE data, so the edit appears to be silently discarded.
      // Mirror the server-confirmed update into local SQLite first,
      // then invalidate. Same shape as the highlight fix (b9fd76b).
      if (!wasSavedOffline(variables) && variables.body) {
        try {
          await updateLocalNote(variables.body.note_id, variables.body.content, context?.epoch);
        } catch (e) {
          console.warn('[notes] local mirror after edit failed:', e);
        }
      }

      // Refetch to sync with server
      queryClient.invalidateQueries({ queryKey: notesQueryKey });
      queryClient.invalidateQueries({ queryKey: LOCAL_NOTES_KEY });
    },
  });

  // Delete note mutation
  const deleteMutation = useMutation({
    ...deleteBibleBookNoteRemoveMutation(),
    networkMode: 'always',
    mutationFn: async (variables) => {
      const epoch = currentUserDataEpoch();
      if (isWritingOffline(isOnline)) {
        markSavedOffline(variables);
        if (!variables.query) throw new Error('Missing query');
        const { note_id } = variables.query;
        await addSyncAction('NOTE', 'DELETE', variables.query, undefined, epoch);
        await deleteLocalNote(note_id, epoch);
        return { success: true };
      }
      const fn = deleteBibleBookNoteRemoveMutation().mutationFn;
      if (!fn) throw new Error('Mutation function missing');

      await whenSyncQueueIdle();
      // biome-ignore lint/suspicious/noExplicitAny: context required by type
      const response = await fn(variables, undefined as any);
      if (variables.query)
        await dropQueuedSyncChanges('NOTE', 'DELETE', variables.query).catch(console.warn);
      return response;
    },
    onMutate: async (variables) => {
      // Cancel any outgoing refetches
      await queryClient.cancelQueries({ queryKey: notesQueryKey });

      // Snapshot previous value for rollback
      const previousNotes =
        queryClient.getQueryData<GetBibleBookNotesByUserIdResponse>(notesQueryKey);

      // Optimistically update to the new value
      if (previousNotes && variables.query) {
        const { note_id } = variables.query;

        queryClient.setQueryData<GetBibleBookNotesByUserIdResponse>(notesQueryKey, {
          notes: previousNotes.notes.filter((note) => note.note_id !== note_id),
        });
      }

      // Return context for rollback
      return { previousNotes, epoch: currentUserDataEpoch() };
    },
    onError: (error, _variables, context) => {
      // Rollback to previous state on error
      if (context?.previousNotes) {
        queryClient.setQueryData(notesQueryKey, context.previousNotes);
      }
      console.error('Failed to delete note:', error);
      if (!(error instanceof StaleUserDataWriteError))
        showToast('Failed to delete note. Please try again.', { kind: 'error' });
    },
    onSuccess: async (_data, variables, context) => {
      // Track analytics: NOTE_DELETED event
      if (variables.query) {
        analytics.track(AnalyticsEvent.NOTE_DELETED, {
          noteId: variables.query.note_id,
        });
      }

      // Mirror the deletion into local SQLite — see updateMutation's
      // onSuccess for the rationale (isUserDataSynced UI reads from
      // local DB; online path otherwise leaves stale rows).
      if (!wasSavedOffline(variables) && variables.query) {
        try {
          await deleteLocalNote(variables.query.note_id, context?.epoch);
        } catch (e) {
          console.warn('[notes] local mirror after delete failed:', e);
        }
      }

      // Refetch to sync with server
      queryClient.invalidateQueries({ queryKey: notesQueryKey });
      queryClient.invalidateQueries({ queryKey: LOCAL_NOTES_KEY });
    },
  });

  /**
   * Get notes filtered by chapter
   */
  const getNotesByChapter = (bookId: number, chapterNumber: number): Note[] => {
    return notes.filter((note) => note.book_id === bookId && note.chapter_number === chapterNumber);
  };

  /**
   * Check if a chapter has any notes
   */
  const hasNotes = (bookId: number, chapterNumber: number): boolean => {
    return notes.some((note) => note.book_id === bookId && note.chapter_number === chapterNumber);
  };

  /**
   * Add a note with optimistic update
   */
  const addNote = async (
    bookId: number,
    chapterNumber: number,
    content: string,
    verseNumber?: number
  ): Promise<Note | null> => {
    // Check authentication
    if (!isAuthenticated || !user?.id) {
      console.error('User must be authenticated to add notes');
      return null;
    }

    // Validate content
    if (!content.trim()) {
      console.error('Note content cannot be empty');
      return null;
    }

    // Call mutation
    const body: NoteAddBody = {
      user_id: user.id,
      book_id: bookId,
      chapter_number: chapterNumber,
      content: content.trim(),
      ...(typeof verseNumber === 'number' ? { verse_number: verseNumber } : {}),
    };
    const response = await addMutation.mutateAsync({ body } as PostBibleBookNoteAddData);

    if (response?.note) {
      return {
        note_id: response.note.note_id,
        content: response.note.content,
        created_at: response.note.created_at,
        updated_at: response.note.updated_at,
        book_id: bookId,
        chapter_number: chapterNumber,
        book_name: '', // Will be populated by UI context
        // `verse_id` is the verse's row id, not its number: it was being shown as the verse.
        verse_number: createdVerseNumber(response.note, body),
      };
    }

    return null;
  };

  /**
   * Update a note with optimistic update
   */
  const updateNote = async (noteId: string, content: string): Promise<void> => {
    if (isNoteSaving({ note_id: noteId })) throw new Error('The note is still being saved');

    // Check authentication
    if (!isAuthenticated || !user?.id) {
      console.error('User must be authenticated to update notes');
      return;
    }

    // Validate content
    if (!content.trim()) {
      console.error('Note content cannot be empty');
      return;
    }

    // Call mutation
    await updateMutation.mutateAsync({
      body: {
        note_id: noteId,
        content: content.trim(),
      },
    } as PutBibleBookNoteUpdateData);
  };

  /**
   * Delete a note with optimistic update
   */
  const deleteNote = async (noteId: string): Promise<void> => {
    if (isNoteSaving({ note_id: noteId })) throw new Error('The note is still being saved');

    // Check authentication
    if (!isAuthenticated || !user?.id) {
      console.error('User must be authenticated to delete notes');
      return;
    }

    // Call mutation
    await deleteMutation.mutateAsync({
      query: {
        note_id: noteId,
      },
    } as DeleteBibleBookNoteRemoveData);
  };

  /**
   * Manually refetch notes from API
   */
  const refetchNotes = async (): Promise<void> => {
    if (isAuthenticated && user?.id) {
      await refetch();
    }
  };

  // Combine auth and query loading states
  // Loading if:
  // 1. Auth is still loading, OR
  // 2. Query is actively fetching (remote or local), OR
  // 3. Auth is loaded, we are online, data not yet synced, and query hasn't fetched yet (dataUpdatedAt === 0)
  const isFetchingNotes =
    isAuthLoading ||
    isQueryFetching ||
    isLocalFetching ||
    (isAuthenticated && !isDeviceOffline && !isUserDataSynced && dataUpdatedAt === 0);

  return {
    notes,
    isFetchingNotes,
    isAddingNote: addMutation.isPending,
    isUpdatingNote: updateMutation.isPending,
    isDeletingNote: deleteMutation.isPending,
    addNote,
    updateNote,
    deleteNote,
    getNotesByChapter,
    hasNotes,
    refetchNotes,
  };
}
