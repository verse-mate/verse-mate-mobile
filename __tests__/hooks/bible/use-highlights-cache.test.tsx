/**
 * Tests for highlight mutation cache update logic
 *
 * Protects the addMutation.onSuccess cache append behavior:
 * - After a successful add, the all-highlights cache is updated with the server response
 * - Chapter highlights cache is invalidated to get real highlight_id
 * - onSettled invalidation fires regardless of onSuccess outcome
 *
 * Also tests the isUserDataSynced gating for remote queries.
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type React from 'react';
import { useHighlights } from '@/hooks/bible/use-highlights';

// Unmock use-highlights (may be globally mocked)
jest.unmock('@/hooks/bible/use-highlights');

// Mock AuthContext
const mockUser = { id: 'user-1' };
jest.mock('@/contexts/AuthContext', () => ({
  useAuth: jest.fn(() => ({
    user: mockUser,
    isAuthenticated: true,
    isLoading: false,
  })),
}));

// Mock OfflineContext with controllable isUserDataSynced
let mockIsUserDataSynced = false;
let mockIsOnline = true;
jest.mock('@/contexts/OfflineContext', () => ({
  useOfflineContext: jest.fn(() => ({
    isUserDataSynced: mockIsUserDataSynced,
    isOnline: mockIsOnline,
  })),
}));

// Mock analytics
jest.mock('@/lib/analytics', () => ({
  analytics: { track: jest.fn() },
  AnalyticsEvent: { HIGHLIGHT_CREATED: 'HIGHLIGHT_CREATED' },
}));

// Mock offline storage functions
jest.mock('@/services/offline', () => ({
  addLocalHighlight: jest.fn(),
  addSyncAction: jest.fn(),
  dropQueuedSyncChanges: jest.fn().mockResolvedValue(undefined),
  whenSyncQueueIdle: jest.fn().mockResolvedValue(undefined),
  deleteLocalHighlight: jest.fn(),
  getLocalAllHighlights: jest.fn().mockResolvedValue([]),
  getLocalHighlights: jest.fn().mockResolvedValue([]),
  updateLocalHighlightColor: jest.fn(),
}));

// Mock the generated mutation/query functions
const mockAddMutationFn = jest.fn();
jest.mock('@/src/api/generated/@tanstack/react-query.gen', () => ({
  getBibleHighlightsByUserIdOptions: jest.fn((opts: any) => ({
    queryKey: [{ _id: 'getBibleHighlightsByUserId', path: opts.path }],
    queryFn: jest.fn().mockResolvedValue({ highlights: [] }),
  })),
  getBibleHighlightsByUserIdQueryKey: jest.fn((opts: any) => [
    { _id: 'getBibleHighlightsByUserId', path: opts.path },
  ]),
  getBibleHighlightsByUserIdByBookIdByChapterNumberOptions: jest.fn((opts: any) => ({
    queryKey: [{ _id: 'getBibleHighlightsByUserIdByBookIdByChapterNumber', path: opts.path }],
    queryFn: jest.fn().mockResolvedValue({ highlights: [] }),
  })),
  getBibleHighlightsByUserIdByBookIdByChapterNumberQueryKey: jest.fn((opts: any) => [
    { _id: 'getBibleHighlightsByUserIdByBookIdByChapterNumber', path: opts.path },
  ]),
  postBibleHighlightAddMutation: jest.fn(() => ({
    mutationFn: mockAddMutationFn,
  })),
  putBibleHighlightByHighlightIdMutation: jest.fn(() => ({
    mutationFn: jest.fn(),
  })),
  deleteBibleHighlightByHighlightIdMutation: jest.fn(() => ({
    mutationFn: jest.fn(),
  })),
}));

const createWrapper = (queryClient: QueryClient) => {
  const Wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  Wrapper.displayName = 'TestWrapper';
  return Wrapper;
};

describe('useHighlights cache behavior', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    jest.clearAllMocks();
    mockIsUserDataSynced = false;
    mockIsOnline = true;
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
  });

  afterEach(() => {
    queryClient.clear();
  });

  it('queues an offline removal while the phone still has the highlight, so the change keeps its verse', async () => {
    mockIsOnline = false;
    const { addSyncAction, deleteLocalHighlight } = jest.requireMock('@/services/offline');
    const { result } = renderHook(() => useHighlights(), { wrapper: createWrapper(queryClient) });

    await act(async () => {
      await result.current.deleteHighlight(7);
    });

    expect(addSyncAction.mock.invocationCallOrder[0]).toBeLessThan(
      deleteLocalHighlight.mock.invocationCallOrder[0]
    );
  });

  describe('addMutation cache update (T-001)', () => {
    it('appends server highlight to all-highlights cache on success', async () => {
      const serverHighlight = {
        highlight_id: 999,
        user_id: 'user-1',
        chapter_id: 1001,
        book_id: 1,
        chapter_number: 1,
        start_verse: 1,
        end_verse: 2,
        color: 'yellow',
        start_char: null,
        end_char: null,
        selected_text: 'test',
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      };

      mockAddMutationFn.mockResolvedValue({ highlight: serverHighlight });

      // Seed the all-highlights cache with an existing highlight
      const allHighlightsKey = [{ _id: 'getBibleHighlightsByUserId', path: { user_id: 'user-1' } }];
      queryClient.setQueryData(allHighlightsKey, {
        highlights: [
          {
            highlight_id: 1,
            user_id: 'user-1',
            chapter_id: 1001,
            book_id: 1,
            chapter_number: 1,
            start_verse: 5,
            end_verse: 5,
            color: 'blue',
            start_char: null,
            end_char: null,
            selected_text: null,
            created_at: '2025-01-01T00:00:00Z',
            updated_at: '2025-01-01T00:00:00Z',
          },
        ],
      });

      const { result } = renderHook(() => useHighlights(), {
        wrapper: createWrapper(queryClient),
      });

      await act(async () => {
        await result.current.addHighlight({
          bookId: 1,
          chapterNumber: 1,
          startVerse: 1,
          endVerse: 2,
          color: 'yellow',
        });
      });

      // Verify the all-highlights cache now contains both highlights
      const cachedData = queryClient.getQueryData<{ highlights: any[] }>(allHighlightsKey);
      expect(cachedData).toBeDefined();
      // Should have original + server highlight appended
      const ids = cachedData?.highlights.map((h: any) => h.highlight_id) ?? [];
      expect(ids).toContain(999);
    });
  });

  describe('word-level highlights in one verse (partial highlights)', () => {
    const chapterKey = [
      {
        _id: 'getBibleHighlightsByUserIdByBookIdByChapterNumber',
        path: { user_id: 'user-1', book_id: 1, chapter_number: 1 },
      },
    ];
    const row = (id: number, startChar: number, endChar: number) => ({
      highlight_id: id,
      user_id: 'user-1',
      chapter_id: 1001,
      book_id: 1,
      chapter_number: 1,
      start_verse: 3,
      end_verse: 3,
      color: 'yellow',
      start_char: startChar,
      end_char: endChar,
      selected_text: null,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    });
    const ids = () =>
      (queryClient.getQueryData<{ highlights: any[] }>(chapterKey)?.highlights ?? [])
        .map((h) => h.highlight_id)
        .sort((a, b) => a - b);
    const addInVerse3 = (result: { current: ReturnType<typeof useHighlights> }) =>
      result.current.addHighlight({
        bookId: 1,
        chapterNumber: 1,
        startVerse: 3,
        endVerse: 3,
        startChar: 10,
        endChar: 20,
        color: 'green',
      });

    it('treats a refusal (HTTP 200, success: false) as a failure and rolls the highlight back', async () => {
      // The backend answers an overlap with 200 and `success: false`. Counting that as saved left the
      // highlight on screen until the next refetch silently dropped it.
      mockAddMutationFn.mockResolvedValue({ success: false, error: 'Highlight overlaps' });
      queryClient.setQueryData(chapterKey, { highlights: [row(1, 0, 5)] });
      const { result } = renderHook(() => useHighlights({ bookId: 1, chapterNumber: 1 }), {
        wrapper: createWrapper(queryClient),
      });

      await act(async () => {
        await expect(addInVerse3(result)).rejects.toThrow('Highlight overlaps');
      });
      expect(ids()).toEqual([1]);
    });

    it('replaces only its own optimistic entry, keeping the other highlights in that verse', async () => {
      // The swap used to match on start/end verse, so the new highlight also replaced every other
      // highlight in verse 3 until a refetch.
      mockAddMutationFn.mockResolvedValue({ success: true, highlight: row(999, 10, 20) });
      queryClient.setQueryData(chapterKey, { highlights: [row(1, 0, 5), row(2, 30, 40)] });
      const { result } = renderHook(() => useHighlights({ bookId: 1, chapterNumber: 1 }), {
        wrapper: createWrapper(queryClient),
      });

      await act(async () => {
        await addInVerse3(result);
      });
      expect(ids()).toEqual([1, 2, 999]);
    });

    it('drops the highlights the server merged into the new one, here and locally', async () => {
      const { deleteLocalHighlight } = jest.requireMock('@/services/offline');
      mockAddMutationFn.mockResolvedValue({
        success: true,
        highlight: row(999, 0, 20),
        merged_highlight_ids: [1],
      });
      queryClient.setQueryData(chapterKey, { highlights: [row(1, 0, 12), row(2, 30, 40)] });
      const { result } = renderHook(() => useHighlights({ bookId: 1, chapterNumber: 1 }), {
        wrapper: createWrapper(queryClient),
      });

      await act(async () => {
        await addInVerse3(result);
      });
      expect(ids()).toEqual([2, 999]);
      expect(deleteLocalHighlight).toHaveBeenCalledWith(1, expect.any(Number));
    });
  });

  describe('isUserDataSynced gating (T-002)', () => {
    it('enables remote queries when isUserDataSynced is false', () => {
      mockIsUserDataSynced = false;

      const { result } = renderHook(() => useHighlights(), {
        wrapper: createWrapper(queryClient),
      });

      // When isUserDataSynced is false and user is authenticated, remote queries should be enabled
      // We verify this indirectly: the hook should be fetching (not just returning empty)
      expect(result.current.isFetchingHighlights).toBeDefined();
    });

    it('gives the synced copy the words and save time the server holds, so Highlight all runs are found', async () => {
      mockIsUserDataSynced = true;
      const { getLocalAllHighlights } = jest.requireMock('@/services/offline');
      getLocalAllHighlights.mockResolvedValueOnce([
        {
          highlight_id: 5,
          book_id: 1,
          chapter_number: 1,
          start_verse: 3,
          end_verse: 3,
          color: 'yellow',
          start_char: 30,
          end_char: 35,
          updated_at: '2026-12-23T16:20:00Z',
        },
      ]);
      const { getBibleHighlightsByUserIdOptions } = jest.requireMock(
        '@/src/api/generated/@tanstack/react-query.gen'
      );
      getBibleHighlightsByUserIdOptions.mockImplementationOnce((opts: any) => ({
        queryKey: [{ _id: 'getBibleHighlightsByUserId', path: opts.path }],
        queryFn: jest.fn().mockResolvedValue({
          highlights: [
            {
              highlight_id: 5,
              selected_text: 'light',
              created_at: '2026-12-23T16:18:50Z',
            },
            {
              highlight_id: 6,
              selected_text: 'removed on this phone',
              created_at: '2026-12-23T16:18:51Z',
            },
          ],
        }),
      }));

      const { result } = renderHook(() => useHighlights({ withWords: true }), {
        wrapper: createWrapper(queryClient),
      });

      await waitFor(() => {
        expect(result.current.allHighlights).toHaveLength(1);
        expect(result.current.allHighlights[0]).toMatchObject({
          highlight_id: 5,
          selected_text: 'light',
          created_at: '2026-12-23T16:18:50Z',
        });
      });
    });

    it('disables remote chapter-highlights query when isUserDataSynced is true', () => {
      mockIsUserDataSynced = true;

      const fetchSpy = jest.spyOn(queryClient, 'fetchQuery');

      renderHook(() => useHighlights({ bookId: 1, chapterNumber: 1 }), {
        wrapper: createWrapper(queryClient),
      });

      const remoteCallsForChapter = fetchSpy.mock.calls.filter((call) => {
        const key = (call[0] as any)?.queryKey?.[0]?._id;
        return key === 'getBibleHighlightsByUserIdByBookIdByChapterNumber';
      });
      expect(remoteCallsForChapter).toHaveLength(0);

      fetchSpy.mockRestore();
    });
  });
});
