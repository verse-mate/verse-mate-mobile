import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { HttpResponse, http } from 'msw';
import type { ReactNode } from 'react';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { useNotes } from '@/hooks/bible/use-notes';
import { isNoteSaving, newSavingId } from '@/lib/notes/saving';
import { addLocalNote, addSyncAction, deleteLocalNote, getLocalAllNotes } from '@/services/offline';
import { resetNotesStore } from '../../mocks/handlers/notes.handlers';
import { server } from '../../mocks/server';

const API_BASE_URL = 'http://localhost:4000';
const TEST_USER_ID = 'user-1234567890';

jest.mock('@/lib/auth/token-storage', () => ({
  getAccessToken: jest.fn().mockResolvedValue('mock-access-token-user-1234567890'),
  setAccessToken: jest.fn().mockResolvedValue(undefined),
  clearTokens: jest.fn().mockResolvedValue(undefined),
}));

const mockOffline = { isOnline: true, isUserDataSynced: true };
jest.mock('@/contexts/OfflineContext', () => ({
  useOfflineContext: () => mockOffline,
}));

jest.mock('@/services/offline', () => ({
  ...jest.requireActual('@/services/offline'),
  getLocalAllNotes: jest.fn().mockResolvedValue([]),
  addLocalNote: jest.fn().mockResolvedValue(undefined),
  addSyncAction: jest.fn().mockResolvedValue(undefined),
  deleteLocalNote: jest.fn().mockResolvedValue(undefined),
}));

describe('useNotes with the account data kept on the phone', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    jest.clearAllMocks();
    mockOffline.isOnline = true;
    mockOffline.isUserDataSynced = true;
    const onPhone: unknown[] = [];
    jest.mocked(addLocalNote).mockImplementation(async (note) => {
      onPhone.push(note);
    });
    jest.mocked(getLocalAllNotes).mockImplementation(async () => [...onPhone] as never);
    resetNotesStore();
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    server.use(
      http.get(`${API_BASE_URL}/auth/session`, () =>
        HttpResponse.json({ id: TEST_USER_ID, email: 'test@example.com' })
      )
    );
  });

  afterEach(() => {
    queryClient.clear();
    server.restoreHandlers();
  });

  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>{children}</AuthProvider>
    </QueryClientProvider>
  );

  const ready = async () => {
    const { result } = renderHook(() => ({ ...useNotes(), signedIn: useAuth().isAuthenticated }), {
      wrapper,
    });
    await waitFor(() => expect(result.current.signedIn).toBe(true));
    await waitFor(() =>
      expect(queryClient.getQueryData(['local-notes-offline-fallback'])).toEqual([])
    );
    return result;
  };

  it('lists a note while it is saving, then under its saved id', async () => {
    let answer: () => void = () => {};
    const answered = new Promise<void>((resolve) => {
      answer = resolve;
    });
    server.use(
      http.post(`${API_BASE_URL}/bible/book/note/add`, async ({ request }) => {
        const body = (await request.json()) as { content: string };
        await answered;
        const now = new Date().toISOString();
        return HttpResponse.json({
          success: true,
          note: { note_id: 'note-held', content: body.content, created_at: now, updated_at: now },
        });
      })
    );
    const result = await ready();

    let adding: Promise<unknown> = Promise.resolve();
    act(() => {
      adding = result.current.addNote(1, 1, 'Written while saving');
    });
    await waitFor(() =>
      expect(result.current.notes.map((note) => note.content)).toContain('Written while saving')
    );

    answer();
    await act(async () => {
      await adding;
    });
    await waitFor(() =>
      expect(
        result.current.notes
          .filter((note) => note.content === 'Written while saving')
          .map((note) => note.note_id)
      ).toEqual(['note-held'])
    );
  });

  it('keeps a saved note listed when copying it to the phone fails', async () => {
    jest.mocked(addLocalNote).mockRejectedValueOnce(new Error('disk full'));
    const result = await ready();

    await act(async () => {
      await result.current.addNote(1, 1, 'Saved but not copied');
    });
    await new Promise((resolve) => setTimeout(resolve, 50));

    const copies = result.current.notes.filter((note) => note.content === 'Saved but not copied');
    expect(copies).toHaveLength(1);
    expect(isNoteSaving(copies[0])).toBe(false);
  });

  it('takes only the failed note out of the list when a save fails', async () => {
    const result = await ready();
    queryClient.setQueryData(
      ['local-notes-offline-fallback'],
      [{ note_id: 'kept-1', content: 'Already here', book_id: 1, chapter_number: 1 }]
    );
    let answer: () => void = () => {};
    const answered = new Promise<void>((resolve) => {
      answer = resolve;
    });
    server.use(
      http.post(`${API_BASE_URL}/bible/book/note/add`, async () => {
        await answered;
        return HttpResponse.json({ message: 'nope' }, { status: 500 });
      })
    );

    let adding: Promise<unknown> = Promise.resolve();
    act(() => {
      adding = result.current.addNote(1, 1, 'Will fail').catch(() => {});
    });
    await waitFor(() =>
      expect(result.current.notes.map((note) => note.content)).toContain('Will fail')
    );
    queryClient.setQueryData<{ note_id: string; content: string }[]>(
      ['local-notes-offline-fallback'],
      (current) => [{ note_id: 'other-1', content: 'Added meanwhile' }, ...(current ?? [])]
    );
    answer();
    await act(async () => {
      await adding;
    });

    expect(result.current.notes.map((note) => note.content)).toEqual([
      'Added meanwhile',
      'Already here',
    ]);
  });

  it('reads the list again when the save answers without the note', async () => {
    const result = await ready();
    server.use(
      http.post(`${API_BASE_URL}/bible/book/note/add`, () => HttpResponse.json({ success: true }))
    );

    await act(async () => {
      await result.current.addNote(1, 1, 'No note in the answer');
    });

    await waitFor(() => expect(result.current.notes.filter(isNoteSaving)).toEqual([]));
  });

  it('lists a saved note when the phone list is read again while it saves', async () => {
    let answer: () => void = () => {};
    const answered = new Promise<void>((resolve) => {
      answer = resolve;
    });
    server.use(
      http.post(`${API_BASE_URL}/bible/book/note/add`, async ({ request }) => {
        const body = (await request.json()) as { content: string };
        await answered;
        const now = new Date().toISOString();
        return HttpResponse.json({
          success: true,
          note: { note_id: 'note-held', content: body.content, created_at: now, updated_at: now },
        });
      })
    );
    const result = await ready();

    let adding: Promise<unknown> = Promise.resolve();
    act(() => {
      adding = result.current.addNote(1, 1, 'Read again meanwhile');
    });
    await waitFor(() =>
      expect(result.current.notes.map((note) => note.content)).toContain('Read again meanwhile')
    );
    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: ['local-notes-offline-fallback'] });
    });
    await waitFor(() => expect(result.current.notes).toEqual([]));

    answer();
    await act(async () => {
      await adding;
    });
    await waitFor(() =>
      expect(result.current.notes.map((note) => note.note_id)).toEqual(['note-held'])
    );
  });

  it('sends nothing for a note that is still saving', async () => {
    const sent = jest.fn();
    server.use(
      http.delete(`${API_BASE_URL}/bible/book/note/remove`, () => {
        sent();
        return HttpResponse.json({ success: true });
      }),
      http.put(`${API_BASE_URL}/bible/book/note/update`, () => {
        sent();
        return HttpResponse.json({ success: true });
      })
    );
    const result = await ready();

    await act(async () => {
      await expect(result.current.deleteNote(newSavingId())).rejects.toThrow();
      await expect(result.current.updateNote(newSavingId(), 'Edited too early')).rejects.toThrow();
    });

    expect(sent).not.toHaveBeenCalled();
  });

  it('keeps a note saving online out of the phone list when the account data is not on it', async () => {
    mockOffline.isUserDataSynced = false;
    queryClient.setQueryData(['local-notes-offline-fallback'], []);
    let answer: () => void = () => {};
    const answered = new Promise<void>((resolve) => {
      answer = resolve;
    });
    server.use(
      http.post(`${API_BASE_URL}/bible/book/note/add`, async () => {
        await answered;
        return HttpResponse.json({ success: true });
      })
    );
    const { result } = renderHook(() => ({ ...useNotes(), signedIn: useAuth().isAuthenticated }), {
      wrapper,
    });
    await waitFor(() => expect(result.current.signedIn).toBe(true));

    let adding: Promise<unknown> = Promise.resolve();
    act(() => {
      adding = result.current.addNote(1, 1, 'Not on the phone');
    });
    await waitFor(() => expect(result.current.isAddingNote).toBe(true));

    expect(queryClient.getQueryData(['local-notes-offline-fallback'])).toEqual([]);
    answer();
    await act(async () => {
      await adding;
    });
  });

  it('lists a note written offline once, under the id it is kept by on the phone', async () => {
    mockOffline.isOnline = false;
    const result = await ready();

    await act(async () => {
      await result.current.addNote(1, 1, 'Written offline');
    });

    const keptAs = jest.mocked(addLocalNote).mock.calls[0][0].note_id;
    await waitFor(() =>
      expect(
        result.current.notes
          .filter((note) => note.content === 'Written offline')
          .map((note) => note.note_id)
      ).toEqual([keptAs])
    );
  });

  it('queues an offline removal while the phone still has the note, so the change keeps its verse', async () => {
    mockOffline.isOnline = false;
    const result = await ready();

    await act(async () => {
      await result.current.deleteNote('n1');
    });

    expect(jest.mocked(addSyncAction).mock.invocationCallOrder[0]).toBeLessThan(
      jest.mocked(deleteLocalNote).mock.invocationCallOrder[0]
    );
  });
});
