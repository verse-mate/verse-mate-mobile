import { render, screen } from '@testing-library/react-native';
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
    process.env.EXPO_PUBLIC_WEB_URL = originalWebUrl;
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
    openURL.mockRestore();
  });
});
