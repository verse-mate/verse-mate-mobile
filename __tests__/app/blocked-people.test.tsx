import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { HttpResponse, http } from 'msw';
import { AccessibilityInfo } from 'react-native';
import BlockedPeopleScreen from '@/app/blocked-people';
import { BlockedPeopleRow } from '@/components/settings/BlockedPeopleRow';
import { useAuth } from '@/contexts/AuthContext';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { changeLanguage, initI18n } from '@/lib/i18n';
import {
  mockBruno,
  mockCommentsServer,
  mockHiddenPerson,
  resetMockComments,
} from '../mocks/handlers/comments.handlers';
import { server } from '../mocks/server';

const mockShowToast = jest.fn();

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn() },
  useFocusEffect: jest.fn(),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: jest.fn() }));
jest.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ showToast: mockShowToast }) }));

const clara = { ...mockBruno, id: 'clara', first_name: 'Clara', full_name: 'Clara Nunes' };

const show = (screenful: React.ReactElement) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  render(
    <QueryClientProvider client={client}>
      <ThemeProvider>{screenful}</ThemeProvider>
    </QueryClientProvider>
  );
  return client;
};
const press = async (testID: string) => {
  await act(async () => {
    fireEvent.press(screen.getByTestId(testID));
  });
};
const gone = (text: string) =>
  waitFor(() => {
    if (screen.queryByText(text)) throw new Error(`Still on the screen: ${text}`);
  });

beforeAll(() => initI18n('en'));

beforeEach(async () => {
  resetMockComments();
  mockShowToast.mockClear();
  (useAuth as jest.Mock).mockReturnValue({ user: { id: 'ana' } });
  await changeLanguage('en');
});

describe('Blocked People in Settings', () => {
  const answered = () => {
    const asked = jest.fn();
    server.events.on('response:mocked', asked);
    return () => waitFor(() => expect(asked).toHaveBeenCalled());
  };
  afterEach(() => server.events.removeAllListeners());

  it('says how many, and opens the list', async () => {
    mockCommentsServer.blocked = [mockBruno, clara];
    show(<BlockedPeopleRow />);

    const row = await screen.findByRole('button', { name: 'Blocked People. 2 people' });
    fireEvent.press(row);
    expect(router.push).toHaveBeenCalledWith('/blocked-people');
  });

  it('is not there with nobody blocked', async () => {
    const answer = answered();
    show(<BlockedPeopleRow />);
    await answer();

    expect(screen.toJSON()).toBeNull();
  });

  it('is not there, and asks nothing, signed out', async () => {
    mockCommentsServer.blocked = [mockBruno];
    (useAuth as jest.Mock).mockReturnValue({ user: null });
    const asked = jest.fn();
    server.events.on('request:start', asked);
    show(<BlockedPeopleRow />);
    await act(async () => {});

    expect(screen.toJSON()).toBeNull();
    expect(asked).not.toHaveBeenCalled();
  });
});

describe('the people an account blocked', () => {
  it('shows each one, and no name of a person the team hid', async () => {
    mockCommentsServer.blocked = [mockBruno, mockHiddenPerson];
    show(<BlockedPeopleScreen />);

    expect(await screen.findByText('Bruno Lima')).toBeTruthy();
    expect(screen.getByText('VerseMate reader')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Unblock Bruno' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Unblock VerseMate reader' })).toBeTruthy();
  });

  it('unblocks one, says so, and keeps the others', async () => {
    const said = jest.spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions');
    mockCommentsServer.blocked = [mockBruno, clara];
    show(<BlockedPeopleScreen />);
    await screen.findByText('Bruno Lima');
    await press(`unblock-${mockBruno.id}`);

    await gone('Bruno Lima');
    expect(mockCommentsServer.blocked).toEqual([clara]);
    expect(screen.getByText('Clara Nunes')).toBeTruthy();
    expect(said).toHaveBeenCalledWith('Bruno is unblocked', { queue: true });
    said.mockRestore();
  });

  it('does not bring back a person when an older list arrives after they were unblocked', async () => {
    mockCommentsServer.blocked = [mockBruno, clara];
    const queries = show(<BlockedPeopleScreen />);
    await screen.findByText('Bruno Lima');
    let release = () => {};
    server.use(
      http.get('http://localhost:4000/people/blocked', async () => {
        await new Promise<void>((done) => {
          release = done;
        });
        return HttpResponse.json({ people: [mockBruno, clara] });
      })
    );
    void queries.refetchQueries();
    await press(`unblock-${mockBruno.id}`);
    await gone('Bruno Lima');
    await act(async () => {
      release();
      await new Promise((done) => setTimeout(done, 50));
    });

    expect(screen.queryByText('Bruno Lima')).toBeNull();
  });

  it('says that nobody is left', async () => {
    mockCommentsServer.blocked = [mockBruno];
    show(<BlockedPeopleScreen />);
    await screen.findByText('Bruno Lima');
    await press(`unblock-${mockBruno.id}`);

    expect(await screen.findByText('You haven’t blocked anyone.')).toBeTruthy();
  });

  it('keeps the person in the list when it did not work', async () => {
    mockCommentsServer.blocked = [mockBruno];
    server.use(
      http.delete('http://localhost:4000/people/:id/block', () =>
        HttpResponse.json({ error: 'INTERNAL' }, { status: 500 })
      )
    );
    show(<BlockedPeopleScreen />);
    await screen.findByText('Bruno Lima');
    await press(`unblock-${mockBruno.id}`);

    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith('Bruno wasn’t unblocked. Try again.', {
        kind: 'error',
        masked: true,
      })
    );
    expect(screen.getByText('Bruno Lima')).toBeTruthy();
  });

  it('can be asked for again when it does not load, in the app’s language', async () => {
    await changeLanguage('pt');
    mockCommentsServer.blocked = [mockBruno];
    server.use(
      http.get(
        'http://localhost:4000/people/blocked',
        () => HttpResponse.json({ error: 'INTERNAL' }, { status: 500 }),
        { once: true }
      )
    );
    show(<BlockedPeopleScreen />);
    await screen.findByText('Não foi possível carregar as pessoas bloqueadas');
    await press('blocked-people-retry');

    expect(await screen.findByText('Bruno Lima')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Desbloquear Bruno' })).toBeTruthy();
  });
});
