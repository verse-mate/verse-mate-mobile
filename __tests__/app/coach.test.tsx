import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Linking } from 'react-native';
import CoachScreen from '@/app/coach';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { getAccessToken } from '@/lib/auth/token-storage';

const mockGoBack = jest.fn();
// A WebView whose ref can go back, like the real one (the shared mock is a plain View without methods).
jest.mock('react-native-webview', () => {
  const { View } = jest.requireActual('react-native');
  const { forwardRef, useImperativeHandle } = jest.requireActual('react');
  const WebView = forwardRef((props: object, ref: unknown) => {
    useImperativeHandle(ref, () => ({ goBack: mockGoBack }));
    return <View {...props} />;
  });
  return { WebView };
});
jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: 'light' },
}));
jest.mock('expo-router', () => ({
  router: { back: jest.fn() },
  Stack: { Screen: () => null },
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@/lib/auth/token-storage', () => ({ getAccessToken: jest.fn() }));
jest.mock('posthog-react-native', () => {
  const { View } = require('react-native');
  return { PostHogMaskView: View };
});

const token = getAccessToken as jest.Mock;
const originalWebUrl = process.env.EXPO_PUBLIC_WEB_URL;

async function openPortal() {
  render(
    <ThemeProvider>
      <CoachScreen />
    </ThemeProvider>
  );
  return screen.findByTestId('coach-portal');
}

describe('Coaching screen', () => {
  beforeEach(() => {
    process.env.EXPO_PUBLIC_WEB_URL = 'https://app.versemate.org';
  });

  afterEach(() => {
    if (originalWebUrl === undefined) {
      // biome-ignore lint/performance/noDelete: assigning undefined to process.env stores the string "undefined"
      delete process.env.EXPO_PUBLIC_WEB_URL;
    } else {
      process.env.EXPO_PUBLIC_WEB_URL = originalWebUrl;
    }
  });

  it("opens the portal in the app, signed in with the app's session, kept off disk", async () => {
    token.mockResolvedValue('app-session');
    const portal = await openPortal();
    // The portal opens in the app's theme (the test theme is light)
    expect(portal.props.source).toEqual({
      uri: 'https://app.versemate.org/coach?in_app=1&theme=light',
    });
    expect(portal.props.incognito).toBe(true);
    expect(portal.props.injectedJavaScriptBeforeContentLoaded).toContain('"app-session"');
    expect(portal.props.injectedJavaScriptBeforeContentLoaded).toContain(
      '"https://app.versemate.org"'
    );
  });

  it('opens the portal signed out when the app has no session', async () => {
    token.mockResolvedValue(null);
    const portal = await openPortal();
    expect(portal.props.injectedJavaScriptBeforeContentLoaded).toBeUndefined();
  });

  it('keeps portal pages in the app and sends every other link to the browser', async () => {
    token.mockResolvedValue(null);
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const portal = await openPortal();
    const decide = portal.props.onShouldStartLoadWithRequest;

    expect(decide({ url: 'https://app.versemate.org/coach/sessions', isTopFrame: true })).toBe(
      true
    );
    expect(openURL).not.toHaveBeenCalled();

    expect(decide({ url: 'https://zoom.us/j/5551234567', isTopFrame: true })).toBe(false);
    expect(openURL).toHaveBeenCalledWith('https://zoom.us/j/5551234567');

    expect(decide({ url: 'versemate://e2e-auth?accessToken=x', isTopFrame: true })).toBe(false);
    expect(openURL).toHaveBeenCalledTimes(1);

    expect(decide({ url: 'https://app.versemate.org/bible/john/3', isTopFrame: true })).toBe(false);
    expect(openURL).toHaveBeenLastCalledWith('https://app.versemate.org/bible/john/3');

    expect(decide({ url: 'https://app.versemate.org/logout', isTopFrame: true })).toBe(false);
    expect(openURL).toHaveBeenCalledTimes(2);
    openURL.mockRestore();
  });

  it('keeps embedded frames in the portal', async () => {
    token.mockResolvedValue(null);
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const portal = await openPortal();
    const decide = portal.props.onShouldStartLoadWithRequest;
    expect(decide({ url: 'https://player.example/embed/1', isTopFrame: false })).toBe(true);
    expect(decide({ url: 'tel:+15550100', isTopFrame: false })).toBe(false);
    expect(openURL).not.toHaveBeenCalled();
    openURL.mockRestore();
  });

  it('opens the portal signed out when the session cannot be read', async () => {
    token.mockRejectedValue(new Error('keychain'));
    const portal = await openPortal();
    expect(portal.props.injectedJavaScriptBeforeContentLoaded).toBeUndefined();
  });

  it('says where the portal is when the page cannot load', async () => {
    token.mockResolvedValue(null);
    const portal = await openPortal();
    await act(async () => fireEvent(portal, 'error'));
    expect(
      screen.getByText(/Visit https:\/\/app\.versemate\.org\/coach in your browser\./)
    ).toBeTruthy();
    expect(screen.queryByTestId('coach-portal')).toBeNull();

    fireEvent.press(screen.getByTestId('coach-portal-retry'));
    expect(await screen.findByTestId('coach-portal')).toBeTruthy();
  });

  it("goes back through the portal's pages before leaving Coaching", async () => {
    token.mockResolvedValue(null);
    mockGoBack.mockClear();
    (router.back as jest.Mock).mockClear();
    const portal = await openPortal();

    // On a portal page with a page before it: the header's back arrow goes to that page.
    await act(async () => portal.props.onNavigationStateChange({ canGoBack: true }));
    await act(async () => fireEvent.press(screen.getByTestId('coach-back-button')));
    expect(mockGoBack).toHaveBeenCalledTimes(1);
    expect(router.back).not.toHaveBeenCalled();

    // Back on the portal's first page: it leaves Coaching.
    await act(async () => portal.props.onNavigationStateChange({ canGoBack: false }));
    await act(async () => fireEvent.press(screen.getByTestId('coach-back-button')));
    expect(mockGoBack).toHaveBeenCalledTimes(1);
    expect(router.back).toHaveBeenCalledTimes(1);
  });

  it('says it cannot open the portal when no web address is set', async () => {
    // biome-ignore lint/performance/noDelete: assigning undefined to process.env stores the string "undefined"
    delete process.env.EXPO_PUBLIC_WEB_URL;
    token.mockResolvedValue(null);
    render(
      <ThemeProvider>
        <CoachScreen />
      </ThemeProvider>
    );
    expect(await screen.findByTestId('coach-portal-error')).toBeTruthy();
    expect(screen.queryByTestId('coach-portal')).toBeNull();
  });
});
