import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { HttpResponse, http } from 'msw';
import type { ReactNode } from 'react';
import { AuthProvider } from '@/contexts/AuthContext';
import { useNotes } from '@/hooks/bible/use-notes';
import { addLocalNote } from '@/services/offline';
import { resetNotesStore } from '../../mocks/handlers/notes.handlers';
import { server } from '../../mocks/server';

const API_BASE_URL = 'http://localhost:4000';
const TEST_USER_ID = 'user-1234567890';

jest.mock('@/lib/auth/token-storage', () => ({
  getAccessToken: jest.fn().mockResolvedValue('mock-access-token-user-1234567890'),
  setAccessToken: jest.fn().mockResolvedValue(undefined),
  clearTokens: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('@/contexts/OfflineContext', () => ({
  useOfflineContext: () => ({ isOnline: true, isUserDataSynced: true }),
}));

jest.mock('@/services/offline', () => ({
  ...jest.requireActual('@/services/offline'),
  getLocalAllNotes: jest.fn().mockResolvedValue([]),
  addLocalNote: jest.fn().mockResolvedValue(undefined),
}));

describe('useNotes with the account data kept on the phone', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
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
    const { result } = renderHook(() => useNotes(), { wrapper });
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
    const copies = result.current.notes.filter((note) => note.content === 'Written while saving');
    expect(copies).toHaveLength(1);
    expect(copies[0].note_id).not.toMatch(/^temp-/);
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
    expect(copies[0].note_id).not.toMatch(/^temp-/);
  });
});
