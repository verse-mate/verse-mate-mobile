import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { HttpResponse, http } from 'msw';
import type { ReactNode } from 'react';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { useBookmarks } from '@/hooks/bible/use-bookmarks';
import { useHighlights } from '@/hooks/bible/use-highlights';
import { useNotes } from '@/hooks/bible/use-notes';
import { addSyncAction } from '@/services/offline';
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
  bookmarks: [] as { book_id: number; chapter_number: number }[],
};

jest.mock('@/services/offline', () => ({
  ...jest.requireActual('@/services/offline'),
  getLocalAllNotes: jest.fn(async () => [...mockPhone.notes]),
  addLocalNote: jest.fn(async (note) => {
    mockPhone.notes.push(note);
  }),
  updateLocalNote: jest.fn().mockResolvedValue(undefined),
  deleteLocalNote: jest.fn().mockResolvedValue(undefined),
  getLocalAllHighlights: jest.fn(async () => [...mockPhone.highlights]),
  getLocalHighlights: jest.fn(async (_book: number, chapter: number) =>
    mockPhone.highlights.filter((highlight) => highlight.chapter_number === chapter)
  ),
  addLocalHighlight: jest.fn(async (highlight) => {
    mockPhone.highlights.push(highlight);
  }),
  updateLocalHighlightColor: jest.fn().mockResolvedValue(undefined),
  deleteLocalHighlight: jest.fn().mockResolvedValue(undefined),
  getLocalBookmarks: jest.fn(async () => [...mockPhone.bookmarks]),
  addLocalBookmark: jest.fn(async (bookmark) => {
    mockPhone.bookmarks.push(bookmark);
  }),
  deleteLocalBookmarkByChapter: jest.fn(async (book: number, chapter: number) => {
    mockPhone.bookmarks = mockPhone.bookmarks.filter(
      (bookmark) => bookmark.book_id !== book || bookmark.chapter_number !== chapter
    );
  }),
  addSyncAction: jest.fn().mockResolvedValue(undefined),
}));

const SETTLE_LIMIT_MS = 1000;

function settlesSoon(work: Promise<unknown>): Promise<'settled' | 'still pending'> {
  return Promise.race([
    work.then(
      () => 'settled' as const,
      () => 'settled' as const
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
    return jest.mocked(addSyncAction).mock.calls.map(([type, action]) => `${type} ${action}`);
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
});
