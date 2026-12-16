import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as WebBrowser from 'expo-web-browser';
import { HttpResponse, http } from 'msw';
import { Platform } from 'react-native';
import { HamburgerMenu } from '@/components/bible/HamburgerMenu';
import * as authContext from '@/contexts/AuthContext';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { coachMeAdmin, coachMeLeader } from '../../mocks/handlers/coach.handlers';
import { server } from '../../mocks/server';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), back: jest.fn() } }));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn() }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

const PORTAL = 'https://app.versemate.org/coach';
const COACH_ME = 'http://localhost:4000/coach/me';
const openBrowser = WebBrowser.openBrowserAsync as jest.Mock;

const forbidden = () =>
  http.get(COACH_ME, () => HttpResponse.json({ error: 'Forbidden' }, { status: 403 }));
const answering = (body: object) => http.get(COACH_ME, () => HttpResponse.json(body));

let account: { id: string } | null = null;
let restore: (() => void)[] = [];
const originalWebUrl = process.env.EXPO_PUBLIC_WEB_URL;

function signIn(id: string | null) {
  account = id ? { id } : null;
}

function renderMenu() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const real = (authContext as { useAuth: () => authContext.AuthContextValue }).useAuth;
  const spy = jest.spyOn(authContext, 'useAuth').mockImplementation(() => ({
    ...real(),
    isAuthenticated: account !== null,
    user: account as never,
    logout: async () => {},
  }));
  restore.push(() => spy.mockRestore());
  const onClose = jest.fn();
  const tree = () => (
    <QueryClientProvider client={queryClient}>
      <authContext.AuthProvider>
        <ThemeProvider>
          <HamburgerMenu visible onClose={onClose} />
        </ThemeProvider>
      </authContext.AuthProvider>
    </QueryClientProvider>
  );
  const view = render(tree());
  return { onClose, rerenderMenu: () => view.rerender(tree()), queryClient };
}

const rowIds = () =>
  screen
    .queryAllByTestId(/^menu-item-/)
    .map((node) => node.props.testID as string)
    .filter((id) => id !== 'menu-item-logout' && id !== 'menu-item-login');

describe('HamburgerMenu coaching row', () => {
  beforeEach(() => {
    process.env.EXPO_PUBLIC_WEB_URL = 'https://app.versemate.org';
    openBrowser.mockReset().mockResolvedValue({ type: 'cancel' });
    signIn('user-1');
  });

  afterEach(() => {
    for (const undo of restore) undo();
    restore = [];
    process.env.EXPO_PUBLIC_WEB_URL = originalWebUrl;
  });

  it('shows the row last, after every other row, for a coach', async () => {
    server.use(answering(coachMeLeader));
    renderMenu();
    await screen.findByTestId('menu-item-coaching');
    const ids = rowIds();
    expect(ids[ids.length - 1]).toBe('menu-item-coaching');
    expect(ids.slice(0, -1)).toEqual([
      'menu-item-reading-plans',
      'menu-item-bookmarks',
      'menu-item-notes',
      'menu-item-highlights',
      'menu-item-settings',
      'menu-item-share',
      'menu-item-about',
      'menu-item-giving',
      'menu-item-help',
    ]);
  });

  it('shows the row for a program admin', async () => {
    server.use(answering(coachMeAdmin));
    renderMenu();
    expect(await screen.findByTestId('menu-item-coaching')).toBeTruthy();
  });

  it('opens the portal in the in-app browser and closes the menu on tap', async () => {
    server.use(answering(coachMeLeader));
    const { onClose } = renderMenu();
    fireEvent.press(await screen.findByTestId('menu-item-coaching'));
    await waitFor(() => expect(openBrowser).toHaveBeenCalledWith(PORTAL));
    expect(onClose).toHaveBeenCalled();
  });

  it('tells the reader where the portal is when the browser cannot open', async () => {
    server.use(answering(coachMeLeader));
    openBrowser.mockRejectedValue(new Error('no browser'));
    renderMenu();
    fireEvent.press(await screen.findByTestId('menu-item-coaching'));
    expect(await screen.findByText(PORTAL, { exact: false })).toBeTruthy();
  });

  it('shows no row for a reader the coaching service refuses', async () => {
    server.use(forbidden());
    const { queryClient } = renderMenu();
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    expect(screen.queryByTestId('menu-item-coaching')).toBeNull();
    expect(rowIds()).toHaveLength(9);
  });

  it('shows no row when signed out, and does not ask the service', async () => {
    signIn(null);
    const asked = jest.fn();
    server.use(
      http.get(COACH_ME, () => {
        asked();
        return HttpResponse.json(coachMeLeader);
      })
    );
    renderMenu();
    await act(async () => {});
    expect(screen.queryByTestId('menu-item-coaching')).toBeNull();
    expect(asked).not.toHaveBeenCalled();
  });

  it('shows no row when the first check fails', async () => {
    server.use(http.get(COACH_ME, () => HttpResponse.error()));
    const { queryClient } = renderMenu();
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    expect(screen.queryByTestId('menu-item-coaching')).toBeNull();
  });

  it('keeps the row when a later check fails', async () => {
    server.use(answering(coachMeLeader));
    const { queryClient } = renderMenu();
    await screen.findByTestId('menu-item-coaching');
    server.use(http.get(COACH_ME, () => HttpResponse.error()));
    await act(async () => {
      await queryClient.refetchQueries();
    });
    expect(screen.getByTestId('menu-item-coaching')).toBeTruthy();
  });

  it('follows the account: a coach switching to a reader loses the row, and back', async () => {
    server.use(answering(coachMeLeader));
    const { rerenderMenu, queryClient } = renderMenu();
    await screen.findByTestId('menu-item-coaching');

    server.use(forbidden());
    signIn('user-2');
    rerenderMenu();
    await waitFor(() => expect(screen.queryByTestId('menu-item-coaching')).toBeNull());
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    expect(screen.queryByTestId('menu-item-coaching')).toBeNull();

    server.use(answering(coachMeAdmin));
    signIn('user-3');
    rerenderMenu();
    expect(await screen.findByTestId('menu-item-coaching')).toBeTruthy();
  });

  it('shows no row on the app web build', async () => {
    server.use(answering(coachMeLeader));
    const os = jest.replaceProperty(Platform, 'OS', 'web');
    restore.push(() => os.restore());
    renderMenu();
    await act(async () => {});
    expect(screen.queryByTestId('menu-item-coaching')).toBeNull();
  });

  it('shows no row when the web address is not configured', async () => {
    server.use(answering(coachMeLeader));
    // biome-ignore lint/performance/noDelete: assigning undefined to process.env stores the string "undefined"
    delete process.env.EXPO_PUBLIC_WEB_URL;
    renderMenu();
    await act(async () => {});
    expect(screen.queryByTestId('menu-item-coaching')).toBeNull();
  });
});
