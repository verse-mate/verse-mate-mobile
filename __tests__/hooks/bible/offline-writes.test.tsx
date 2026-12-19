import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { HttpResponse, http } from 'msw';
import type { ReactNode } from 'react';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { newLocalId } from '@/hooks/bible/offline-write';
import { useBookmarks } from '@/hooks/bible/use-bookmarks';
import { useHighlights } from '@/hooks/bible/use-highlights';
import { useNotes } from '@/hooks/bible/use-notes';
import {
  addLocalNote,
  addSyncAction,
  deleteLocalNote,
  StaleUserDataWriteError,
} from '@/services/offline';
import { advanceUserDataEpoch } from '@/services/offline/user-data-epoch';
import { server } from '../../mocks/server';

const API_BASE_URL = 'http://localhost:4000';
const TEST_USER_ID = 'user-1234567890';

jest.mock('@/lib/auth/token-storage', () => ({
  getAccessToken: jest.fn().mockResolvedValue('mock-access-token-user-1234567890'),
  setAccessToken: jest.fn().mockResolvedValue(undefined),
  clearTokens: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(),
  ImpactFeedbackStyle: { Light: 'light' },
}));

const mockOffline = { isOnline: true, isUserDataSynced: false };
jest.mock('@/contexts/OfflineContext', () => ({
  useOfflineContext: () => mockOffline,
}));

const mockPhone = {
  notes: [] as { note_id: string; content: string }[],
  highlights: [] as { highlight_id: number; chapter_number: number; color: string }[],
  bookmarks: [] as { book_id: number; chapter_number: number; insight_type?: string }[],
  queue: [] as string[],
  signOutBeforeWrite: 0,
};

function mockStorageWrite(epoch: number | undefined, write: () => void = () => {}) {
  if (mockPhone.signOutBeforeWrite > 0) {
    mockPhone.signOutBeforeWrite -= 1;
    if (mockPhone.signOutBeforeWrite === 0)
      jest.requireActual('@/services/offline/user-data-epoch').advanceUserDataEpoch();
  }
  const { currentUserDataEpoch: epochNow } = jest.requireActual(
    '@/services/offline/user-data-epoch'
  );
  const { StaleUserDataWriteError: Stale } = jest.requireActual('@/services/offline');
  if (epoch !== undefined && epoch !== epochNow()) return Promise.reject(new Stale());
  write();
  return Promise.resolve();
}

jest.mock('@/services/offline', () => ({
  ...jest.requireActual('@/services/offline'),
  getLocalAllNotes: jest.fn(async () => [...mockPhone.notes]),
  addLocalNote: jest.fn((note, epoch) => mockStorageWrite(epoch, () => mockPhone.notes.push(note))),
  updateLocalNote: jest.fn((noteId, content, epoch) =>
    mockStorageWrite(epoch, () => {
      mockPhone.notes = mockPhone.notes.map((note) =>
        note.note_id === noteId ? { ...note, content } : note
      );
    })
  ),
  deleteLocalNote: jest.fn((noteId, epoch) =>
    mockStorageWrite(epoch, () => {
      mockPhone.notes = mockPhone.notes.filter((note) => note.note_id !== noteId);
    })
  ),
  getLocalAllHighlights: jest.fn(async () => [...mockPhone.highlights]),
  getLocalHighlights: jest.fn(async (_book: number, chapter: number) =>
    mockPhone.highlights.filter((highlight) => highlight.chapter_number === chapter)
  ),
  addLocalHighlight: jest.fn((highlight, epoch) =>
    mockStorageWrite(epoch, () => mockPhone.highlights.push(highlight))
  ),
  updateLocalHighlightColor: jest.fn((highlightId, color, epoch) =>
    mockStorageWrite(epoch, () => {
      mockPhone.highlights = mockPhone.highlights.map((highlight) =>
        highlight.highlight_id === highlightId ? { ...highlight, color } : highlight
      );
    })
  ),
  deleteLocalHighlight: jest.fn((highlightId, epoch) =>
    mockStorageWrite(epoch, () => {
      mockPhone.highlights = mockPhone.highlights.filter(
        (highlight) => highlight.highlight_id !== highlightId
      );
    })
  ),
  getLocalBookmarks: jest.fn(async () => [...mockPhone.bookmarks]),
  addLocalBookmark: jest.fn((bookmark, epoch) =>
    mockStorageWrite(epoch, () => mockPhone.bookmarks.push(bookmark))
  ),
  deleteLocalBookmark: jest.fn((favoriteId, epoch) =>
    mockStorageWrite(epoch, () => {
      mockPhone.bookmarks = mockPhone.bookmarks.filter(
        (bookmark) => (bookmark as { favorite_id?: number }).favorite_id !== favoriteId
      );
    })
  ),
  deleteLocalBookmarkByChapter: jest.fn(
    (book: number, chapter: number, insightType: string | undefined, epoch?: number) =>
      mockStorageWrite(epoch, () => {
        mockPhone.bookmarks = mockPhone.bookmarks.filter(
          (bookmark) =>
            bookmark.book_id !== book ||
            bookmark.chapter_number !== chapter ||
            (bookmark.insight_type || undefined) !== (insightType || undefined)
        );
      })
  ),
  addSyncAction: jest.fn((type, action, _payload, _localId, epoch) =>
    mockStorageWrite(epoch, () => mockPhone.queue.push(`${type} ${action}`))
  ),
}));

const SETTLE_LIMIT_MS = 1000;

function settlesSoon(work: Promise<unknown>): Promise<'settled' | 'failed' | 'still pending'> {
  return Promise.race([
    work.then(
      () => 'settled' as const,
      () => 'failed' as const
    ),
    new Promise<'still pending'>((resolve) =>
      setTimeout(() => resolve('still pending'), SETTLE_LIMIT_MS)
    ),
  ]);
}

describe('notes, highlights and bookmarks written with no connection', () => {
  let queryClient: QueryClient;
  let writesSent: string[];

  beforeEach(() => {
    jest.clearAllMocks();
    mockOffline.isOnline = true;
    mockPhone.notes = [{ note_id: 'kept-on-phone', content: 'Only on the phone' }];
    mockPhone.highlights = [{ highlight_id: 99, chapter_number: 2, color: 'yellow' }];
    mockPhone.bookmarks = [{ book_id: 50, chapter_number: 1 }];
    mockPhone.signOutBeforeWrite = 0;
    mockPhone.queue = [];
    writesSent = [];
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    server.use(
      http.get(`${API_BASE_URL}/auth/session`, () =>
        HttpResponse.json({ id: TEST_USER_ID, email: 'test@example.com' })
      )
    );
    server.events.on('request:start', ({ request }) => {
      if (request.method !== 'GET')
        writesSent.push(`${request.method} ${new URL(request.url).pathname}`);
    });
  });

  afterEach(() => {
    server.events.removeAllListeners();
    onlineManager.setOnline(true);
    queryClient.clear();
    server.restoreHandlers();
  });

  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>{children}</AuthProvider>
    </QueryClientProvider>
  );

  async function signedInThenOffline<T>(useHook: () => T) {
    const rendered = renderHook(() => ({ hook: useHook(), auth: useAuth() }), { wrapper });
    await waitFor(() => expect(rendered.result.current.auth.user?.id).toBe(TEST_USER_ID));
    mockOffline.isOnline = false;
    act(() => onlineManager.setOnline(false));
    rendered.rerender({});
    return rendered;
  }

  async function backOnline() {
    mockOffline.isOnline = true;
    await act(async () => {
      onlineManager.setOnline(true);
      await new Promise((resolve) => setTimeout(resolve, 200));
    });
  }

  function queued() {
    return [...mockPhone.queue];
  }

  it('keeps note writes on the phone and in the sync queue at once, and sends nothing on reconnect', async () => {
    const { result } = await signedInThenOffline(() => useNotes());
    await waitFor(() =>
      expect(result.current.hook.notes.map((note) => note.content)).toContain('Only on the phone')
    );

    let adding!: Promise<unknown>;
    act(() => {
      adding = result.current.hook.addNote(1, 2, 'Written offline');
    });
    expect(await settlesSoon(adding)).toBe('settled');
    await waitFor(() => expect(result.current.hook.isAddingNote).toBe(false));
    await waitFor(() =>
      expect(result.current.hook.notes.map((note) => note.content)).toContain('Written offline')
    );
    expect(await settlesSoon(result.current.hook.updateNote('note-1', 'Edited offline'))).toBe(
      'settled'
    );
    expect(await settlesSoon(result.current.hook.deleteNote('note-1'))).toBe('settled');

    expect(queued()).toEqual(['NOTE CREATE', 'NOTE UPDATE', 'NOTE DELETE']);
    await backOnline();
    expect(writesSent).toEqual([]);
    expect(queued()).toHaveLength(3);
  });

  it('keeps highlight writes on the phone and in the sync queue at once, and sends nothing on reconnect', async () => {
    const { result } = await signedInThenOffline(() =>
      useHighlights({ bookId: 1, chapterNumber: 2 })
    );
    await waitFor(() =>
      expect(result.current.hook.chapterHighlights.map((highlight) => highlight.color)).toEqual([
        'yellow',
      ])
    );

    expect(
      await settlesSoon(
        result.current.hook.addHighlight({
          bookId: 1,
          chapterNumber: 2,
          startVerse: 2,
          endVerse: 2,
          color: 'green',
        })
      )
    ).toBe('settled');
    await waitFor(() =>
      expect(result.current.hook.chapterHighlights.map((highlight) => highlight.color)).toEqual([
        'yellow',
        'green',
      ])
    );
    expect(await settlesSoon(result.current.hook.updateHighlightColor(7, 'blue'))).toBe('settled');
    expect(await settlesSoon(result.current.hook.deleteHighlight(7))).toBe('settled');

    expect(queued()).toEqual(['HIGHLIGHT CREATE', 'HIGHLIGHT UPDATE', 'HIGHLIGHT DELETE']);
    await backOnline();
    expect(writesSent).toEqual([]);
    expect(queued()).toHaveLength(3);
  });

  it('keeps bookmark writes on the phone and in the sync queue at once, and sends nothing on reconnect', async () => {
    const { result } = await signedInThenOffline(() => useBookmarks());
    await waitFor(() => expect(result.current.hook.isBookmarked(50, 1)).toBe(true));

    expect(await settlesSoon(result.current.hook.addBookmark(1, 2))).toBe('settled');
    await waitFor(() => expect(result.current.hook.isBookmarked(1, 2)).toBe(true));
    expect(await settlesSoon(result.current.hook.removeBookmark(1, 2))).toBe('settled');
    await waitFor(() => expect(result.current.hook.isBookmarked(1, 2)).toBe(false));

    expect(queued()).toEqual(['BOOKMARK CREATE', 'BOOKMARK DELETE']);
    await backOnline();
    expect(writesSent).toEqual([]);
    expect(queued()).toHaveLength(2);
  });

  it('queues a note under the id it is kept under on the phone', async () => {
    const { result } = await signedInThenOffline(() => useNotes());

    await act(() => result.current.hook.addNote(1, 2, 'Written offline'));

    const [[written]] = jest.mocked(addLocalNote).mock.calls;
    const [[, , , localId]] = jest.mocked(addSyncAction).mock.calls;
    expect(localId).toBe(written.note_id);
  });

  it('queues a note when the connection drops before the screen hears of it', async () => {
    const { result } = renderHook(() => ({ hook: useNotes(), auth: useAuth() }), { wrapper });
    await waitFor(() => expect(result.current.auth.user?.id).toBe(TEST_USER_ID));
    act(() => onlineManager.setOnline(false));

    expect(await settlesSoon(result.current.hook.addNote(1, 2, 'Written offline'))).toBe('settled');

    expect(queued()).toEqual(['NOTE CREATE']);
    expect(writesSent).toEqual([]);
  });

  it('keeps nothing and queues nothing for a note whose account signed out while it was saving', async () => {
    const { result } = await signedInThenOffline(() => useNotes());
    mockPhone.signOutBeforeWrite = 1;

    let adding!: Promise<unknown>;
    act(() => {
      adding = result.current.hook.addNote(1, 2, 'Written by the previous account');
    });

    await expect(adding).rejects.toBeInstanceOf(StaleUserDataWriteError);
    expect(mockPhone.notes.map((note) => note.content)).toEqual(['Only on the phone']);
    expect(queued()).toEqual([]);
  });

  it('keeps nothing and queues nothing for a highlight or bookmark whose account signed out while it was saving', async () => {
    const highlights = await signedInThenOffline(() =>
      useHighlights({ bookId: 1, chapterNumber: 2 })
    );
    mockPhone.signOutBeforeWrite = 1;
    expect(
      await settlesSoon(
        highlights.result.current.hook.addHighlight({
          bookId: 1,
          chapterNumber: 2,
          startVerse: 3,
          endVerse: 3,
          color: 'green',
        })
      )
    ).toBe('failed');
    highlights.unmount();

    const bookmarks = await signedInThenOffline(() => useBookmarks());
    mockPhone.signOutBeforeWrite = 1;
    expect(await settlesSoon(bookmarks.result.current.hook.addBookmark(1, 3))).toBe('failed');

    expect(mockPhone.highlights.map((highlight) => highlight.color)).toEqual(['yellow']);
    expect(mockPhone.bookmarks).toEqual([{ book_id: 50, chapter_number: 1 }]);
    expect(queued()).toEqual([]);
  });

  it('takes a note back off the phone when its account signs out before it is queued', async () => {
    const { result } = await signedInThenOffline(() => useNotes());
    mockPhone.signOutBeforeWrite = 2;

    expect(
      await settlesSoon(result.current.hook.addNote(1, 2, 'Written by the previous account'))
    ).toBe('failed');

    expect(mockPhone.notes.map((note) => note.content)).toEqual(['Only on the phone']);
    expect(queued()).toEqual([]);
  });

  it('reports why a note could not be queued even when taking it back off the phone fails too', async () => {
    const { result } = await signedInThenOffline(() => useNotes());
    jest.mocked(addSyncAction).mockRejectedValueOnce(new Error('disk full'));
    jest.mocked(deleteLocalNote).mockRejectedValueOnce(new Error('database closed'));

    await expect(result.current.hook.addNote(1, 2, 'Never queued')).rejects.toThrow('disk full');
  });

  it('queues a highlight when the connection drops before the screen hears of it', async () => {
    const { result } = renderHook(
      () => ({ hook: useHighlights({ bookId: 1, chapterNumber: 2 }), auth: useAuth() }),
      { wrapper }
    );
    await waitFor(() => expect(result.current.auth.user?.id).toBe(TEST_USER_ID));
    act(() => onlineManager.setOnline(false));

    expect(
      await settlesSoon(
        result.current.hook.addHighlight({
          bookId: 1,
          chapterNumber: 2,
          startVerse: 4,
          endVerse: 4,
          color: 'blue',
        })
      )
    ).toBe('settled');

    expect(queued()).toEqual(['HIGHLIGHT CREATE']);
    expect(writesSent).toEqual([]);
  });

  it('leaves the phone alone when the account signs out while an online edit is on its way', async () => {
    server.use(
      http.put(`${API_BASE_URL}/bible/book/note/update`, () => {
        advanceUserDataEpoch();
        return HttpResponse.json({ success: true });
      })
    );
    const { result } = renderHook(() => ({ hook: useNotes(), auth: useAuth() }), { wrapper });
    await waitFor(() => expect(result.current.auth.user?.id).toBe(TEST_USER_ID));

    await act(() =>
      result.current.hook.updateNote('kept-on-phone', 'Edited by the previous account')
    );

    expect(mockPhone.notes.map((note) => note.content)).toEqual(['Only on the phone']);
  });

  it('stops highlighting a whole book once its account signs out, and keeps none of it on the phone', async () => {
    let posts = 0;
    server.use(
      http.post(`${API_BASE_URL}/bible/highlight/add`, () => {
        posts += 1;
        if (posts === 1) advanceUserDataEpoch();
        return HttpResponse.json({
          success: true,
          highlight: {
            highlight_id: 500 + posts,
            book_id: 1,
            chapter_number: posts,
            start_verse: 1,
            end_verse: 1,
            color: 'green',
            created_at: '2026-12-18T10:00:00.000Z',
          },
        });
      })
    );
    const { result } = renderHook(
      () => ({ hook: useHighlights({ bookId: 1, chapterNumber: 2 }), auth: useAuth() }),
      { wrapper }
    );
    await waitFor(() => expect(result.current.auth.user?.id).toBe(TEST_USER_ID));

    let highlighting!: Promise<number>;
    act(() => {
      highlighting = result.current.hook.addHighlights(
        Array.from({ length: 10 }, (_, index) => ({
          bookId: 1,
          chapterNumber: index + 1,
          startVerse: 1,
          endVerse: 1,
          color: 'green' as const,
        }))
      );
    });
    await expect(highlighting).rejects.toBeInstanceOf(StaleUserDataWriteError);

    expect(posts).toBeLessThan(10);
    expect(mockPhone.highlights.map((highlight) => highlight.highlight_id)).toEqual([99]);
  });

  it('takes a note back off the phone when it cannot be queued', async () => {
    const { result } = await signedInThenOffline(() => useNotes());
    jest.mocked(addSyncAction).mockRejectedValueOnce(new Error('disk full'));

    let adding!: Promise<unknown>;
    act(() => {
      adding = result.current.hook.addNote(1, 2, 'Never queued');
    });

    expect(await settlesSoon(adding)).toBe('failed');
    await waitFor(() => expect(result.current.hook.isAddingNote).toBe(false));
    expect(mockPhone.notes.map((note) => note.content)).toEqual(['Only on the phone']);
  });

  it('keeps the chapter bookmark when its insight bookmark is removed offline', async () => {
    const { result } = await signedInThenOffline(() => useBookmarks());

    await act(() => result.current.hook.addBookmark(1, 2));
    await act(() => result.current.hook.addInsightBookmark(1, 2, 'summary'));
    await act(() => result.current.hook.removeInsightBookmark(1, 2, 'summary'));

    expect(
      mockPhone.bookmarks
        .filter((bookmark) => bookmark.book_id === 1)
        .map((bookmark) => bookmark.insight_type ?? 'chapter')
    ).toEqual(['chapter']);
  });
});

describe('ids for changes kept only on the phone', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('stay distinct within one millisecond and above the clock', () => {
    jest.spyOn(Date, 'now').mockReturnValue(1_797_636_201_485);

    const ids = [newLocalId(), newLocalId(), newLocalId()];

    expect(new Set(ids).size).toBe(3);
    expect(Math.min(...ids)).toBeGreaterThanOrEqual(1_797_636_201_485);
  });
});
