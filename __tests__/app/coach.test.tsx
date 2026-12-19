import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';
import CoachScreen from '@/app/coach';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { getAccessToken } from '@/lib/auth/token-storage';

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
    expect(portal.props.source).toEqual({ uri: 'https://app.versemate.org/coach?in_app=1' });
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
