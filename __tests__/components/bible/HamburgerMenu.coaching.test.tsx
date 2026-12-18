import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as WebBrowser from 'expo-web-browser';
import { HttpResponse, http } from 'msw';
import { Platform } from 'react-native';
import { HamburgerMenu } from '@/components/bible/HamburgerMenu';
import * as authContext from '@/contexts/AuthContext';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { setPostHogInstance, setupClientInterceptors } from '@/lib/api/client-interceptors';
import { coachMeAdmin, coachMeLeader } from '../../mocks/handlers/coach.handlers';
import { featuresHandler } from '../../mocks/handlers/features.handlers';
import { mockPostHog } from '../../mocks/posthog-mock';
import { server } from '../../mocks/server';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn() },
  useIsFocused: () => true,
}));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn() }));
// The menu reports a failure with the app's toast
const mockShowToast = jest.fn();
jest.mock('@/contexts/ToastContext', () => ({
  useToast: () => ({ showToast: mockShowToast, hideToast: jest.fn() }),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

const PORTAL = 'https://app.versemate.org/coach';
const OPENED = `${PORTAL}?in_app=1`;
const COACH_ME = 'http://localhost:4000/coach/me';
const openBrowser = WebBrowser.openBrowserAsync as jest.Mock;

const forbidden = () =>
  http.get(COACH_ME, () => HttpResponse.json({ error: 'Forbidden' }, { status: 403 }));
const answering = (body: object) => http.get(COACH_ME, () => HttpResponse.json(body));
const counting = (reply: () => Response) => {
  const asked = jest.fn();
  server.use(
    http.get(COACH_ME, () => {
      asked();
      return reply();
    })
  );
  return asked;
};
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 150)));

let account: { id: string } | null = null;
let restore: (() => void)[] = [];
const originalWebUrl = process.env.EXPO_PUBLIC_WEB_URL;

function signIn(id: string | null) {
  account = id ? { id } : null;
}

function renderMenu() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 5 * 60 * 1000 } },
  });
  const real = (authContext as { useAuth: () => authContext.AuthContextValue }).useAuth;
  const spy = jest.spyOn(authContext, 'useAuth').mockImplementation(() => ({
    ...real(),
    isAuthenticated: account !== null,
    user: account as never,
    logout: async () => {},
  }));
  restore.push(() => spy.mockRestore());
  const onClose = jest.fn();
  let menuVisible = true;
  const tree = () => (
    <QueryClientProvider client={queryClient}>
      <authContext.AuthProvider>
        <ThemeProvider>
          <HamburgerMenu visible={menuVisible} onClose={onClose} />
        </ThemeProvider>
      </authContext.AuthProvider>
    </QueryClientProvider>
  );
  const view = render(tree());
  return {
    onClose,
    queryClient,
    rerenderMenu: () => view.rerender(tree()),
    setVisible: (visible: boolean) => {
      menuVisible = visible;
      view.rerender(tree());
    },
  };
}

const rowIds = () =>
  screen
    .queryAllByTestId(/^menu-item-/)
    .map((node) => node.props.testID as string)
    .filter((id) => id !== 'menu-item-logout' && id !== 'menu-item-login');

describe('HamburgerMenu coaching row', () => {
  beforeAll(() => setupClientInterceptors());

  beforeEach(() => {
    process.env.EXPO_PUBLIC_WEB_URL = 'https://app.versemate.org';
    openBrowser.mockReset().mockResolvedValue({ type: 'cancel' });
    signIn('user-1');
    server.use(featuresHandler({ 'reading-plans': true }));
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
    await screen.findByTestId('menu-item-reading-plans');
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

  it('opens the portal in the in-app browser only once the menu has finished closing', async () => {
    server.use(answering(coachMeLeader));
    const { onClose } = renderMenu();
    fireEvent.press(await screen.findByTestId('menu-item-coaching'));
    await settle();
    expect(onClose).toHaveBeenCalled();
    expect(openBrowser).not.toHaveBeenCalled();
    fireEvent(screen.getByTestId('hamburger-menu-modal'), 'dismiss');
    await waitFor(() => expect(openBrowser).toHaveBeenCalledWith(OPENED));
    fireEvent(screen.getByTestId('hamburger-menu-modal'), 'dismiss');
    await settle();
    expect(openBrowser).toHaveBeenCalledTimes(1);
  });

  it('does not open the portal when the menu closes without the row being tapped', async () => {
    server.use(answering(coachMeLeader));
    renderMenu();
    await screen.findByTestId('menu-item-coaching');
    fireEvent(screen.getByTestId('hamburger-menu-modal'), 'dismiss');
    await settle();
    expect(openBrowser).not.toHaveBeenCalled();
  });

  it('tells the reader where the portal is when the browser cannot open', async () => {
    server.use(answering(coachMeLeader));
    openBrowser.mockRejectedValue(new Error('no browser'));
    const { onClose } = renderMenu();
    fireEvent.press(await screen.findByTestId('menu-item-coaching'));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    fireEvent(screen.getByTestId('hamburger-menu-modal'), 'dismiss');
    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith(expect.stringContaining(PORTAL), { kind: 'error' })
    );
  });

  it('shows no row for a reader the coaching service refuses, and does not report it as an error', async () => {
    mockPostHog.captureException.mockClear();
    setPostHogInstance(mockPostHog);
    const asked = counting(() => HttpResponse.json({ error: 'Forbidden' }, { status: 403 }));
    renderMenu();
    await waitFor(() => expect(asked).toHaveBeenCalledTimes(1));
    await settle();
    await screen.findByTestId('menu-item-reading-plans');
    expect(screen.queryByTestId('menu-item-coaching')).toBeNull();
    expect(rowIds()).toHaveLength(9);
    expect(mockPostHog.captureException).not.toHaveBeenCalled();
    setPostHogInstance(null);
  });

  it('reports a failing coaching service, so the 403 exemption is not hiding everything', async () => {
    mockPostHog.captureException.mockClear();
    setPostHogInstance(mockPostHog);
    const asked = counting(() => HttpResponse.json({ error: 'boom' }, { status: 500 }));
    renderMenu();
    await waitFor(() => expect(asked).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(mockPostHog.captureException).toHaveBeenCalled());
    setPostHogInstance(null);
  });

  it('asks once per account while the answer is fresh, however often the menu opens', async () => {
    const asked = counting(() => HttpResponse.json({ error: 'Forbidden' }, { status: 403 }));
    const { setVisible } = renderMenu();
    await waitFor(() => expect(asked).toHaveBeenCalledTimes(1));
    setVisible(false);
    setVisible(true);
    await settle();
    expect(asked).toHaveBeenCalledTimes(1);
  });

  it('does not ask while the menu is closed', async () => {
    const asked = counting(() => HttpResponse.json(coachMeLeader));
    const { setVisible } = renderMenu();
    await waitFor(() => expect(asked).toHaveBeenCalledTimes(1));
    setVisible(false);
    await settle();
    expect(asked).toHaveBeenCalledTimes(1);
  });

  it('shows no row when signed out, and does not ask the service', async () => {
    signIn(null);
    const asked = counting(() => HttpResponse.json(coachMeLeader));
    renderMenu();
    await settle();
    expect(screen.queryByTestId('menu-item-coaching')).toBeNull();
    expect(asked).not.toHaveBeenCalled();
  });

  it('takes the row away when the coach signs out', async () => {
    server.use(answering(coachMeLeader));
    const { rerenderMenu } = renderMenu();
    await screen.findByTestId('menu-item-coaching');
    signIn(null);
    rerenderMenu();
    expect(screen.queryByTestId('menu-item-coaching')).toBeNull();
  });

  it('shows no row when the first check fails', async () => {
    const asked = counting(() => HttpResponse.error());
    renderMenu();
    await waitFor(() => expect(asked).toHaveBeenCalledTimes(1));
    await settle();
    expect(screen.queryByTestId('menu-item-coaching')).toBeNull();
  });

  it('keeps the row when a later check cannot be answered', async () => {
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
    const asked = counting(() => HttpResponse.json(coachMeLeader));
    const os = jest.replaceProperty(Platform, 'OS', 'web');
    restore.push(() => os.restore());
    renderMenu();
    await settle();
    expect(screen.queryByTestId('menu-item-coaching')).toBeNull();
    expect(asked).not.toHaveBeenCalled();
  });

  it('shows no row when the web address is not configured', async () => {
    const asked = counting(() => HttpResponse.json(coachMeLeader));
    // biome-ignore lint/performance/noDelete: assigning undefined to process.env stores the string "undefined"
    delete process.env.EXPO_PUBLIC_WEB_URL;
    renderMenu();
    await settle();
    expect(screen.queryByTestId('menu-item-coaching')).toBeNull();
    expect(asked).not.toHaveBeenCalled();
  });

  it('opens the portal without a doubled slash when the address ends in one', async () => {
    process.env.EXPO_PUBLIC_WEB_URL = 'https://app.versemate.org/';
    server.use(answering(coachMeLeader));
    const { onClose } = renderMenu();
    fireEvent.press(await screen.findByTestId('menu-item-coaching'));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    fireEvent(screen.getByTestId('hamburger-menu-modal'), 'dismiss');
    await waitFor(() => expect(openBrowser).toHaveBeenCalledWith(OPENED));
  });

  it('opens the portal straight away on Android, which has no dismissal to wait for', async () => {
    const os = jest.replaceProperty(Platform, 'OS', 'android');
    restore.push(() => os.restore());
    server.use(answering(coachMeLeader));
    renderMenu();
    fireEvent.press(await screen.findByTestId('menu-item-coaching'));
    await waitFor(() => expect(openBrowser).toHaveBeenCalledWith(OPENED));
  });
});
