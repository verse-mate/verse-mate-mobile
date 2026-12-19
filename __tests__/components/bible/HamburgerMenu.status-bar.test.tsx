import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { Modal, Platform } from 'react-native';
import { HamburgerMenu } from '@/components/bible/HamburgerMenu';
import * as authContext from '@/contexts/AuthContext';
import { AuthProvider } from '@/contexts/AuthContext';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { colors } from '@/theme/tokens';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn() },
  useIsFocused: () => true,
}));

jest.mock('@expo/vector-icons', () => ({ Ionicons: 'Ionicons' }));

jest.mock('@/hooks/offline', () => ({
  ...jest.requireActual('@/hooks/offline'),
  useLogoutWithUnsavedChanges: () => (_logOut: () => void, nothingUnsaved: () => void) =>
    nothingUnsaved(),
}));

const mockShowToast = jest.fn();
jest.mock('@/contexts/ToastContext', () => ({
  useToast: () => ({ showToast: mockShowToast, hideToast: jest.fn() }),
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

let restore: (() => void)[] = [];

function openMenu(platform: 'android' | 'ios', scheme: 'light' | 'dark') {
  const os = jest.replaceProperty(Platform, 'OS', platform);
  const themeModule = jest.requireMock('@/contexts/ThemeContext');
  const theme = themeModule.useTheme();
  const useTheme = jest
    .spyOn(themeModule, 'useTheme')
    .mockReturnValue({ ...theme, mode: scheme, colors: colors[scheme] });
  restore = [() => os.restore(), () => useTheme.mockRestore()];
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AuthProvider>
        <ThemeProvider>
          <HamburgerMenu visible onClose={() => {}} />
        </ThemeProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
  return screen.UNSAFE_getByType(StatusBar).props.style;
}

function menuWindow() {
  return screen
    .UNSAFE_getAllByType(Modal)
    .filter((modal) => modal.props.testID === 'hamburger-menu-modal')[0];
}

describe('HamburgerMenu status bar', () => {
  afterEach(() => {
    for (const undo of restore) undo();
    restore = [];
  });

  it('on Android, draws dark icons over the light panel in the light theme', () => {
    expect(openMenu('android', 'light')).toBe('dark');
  });

  it('on Android, draws light icons over the dark panel in the dark theme', () => {
    expect(openMenu('android', 'dark')).toBe('light');
  });

  it('on iOS, draws dark icons in the light theme too: the dimmed page behind them is still light', () => {
    expect(openMenu('ios', 'light')).toBe('dark');
    expect(menuWindow().props.visible).toBe(true);
  });

  it('on Android, sets the style before the menu window opens, since the window copies it once', async () => {
    openMenu('android', 'light');
    expect(menuWindow().props.visible).toBe(false);
    await waitFor(() => expect(menuWindow().props.visible).toBe(true));
  });

  it('on Android, says "logged out" only after the menu has gone', async () => {
    const os = jest.replaceProperty(Platform, 'OS', 'android');
    const auth = authContext as { useAuth: () => authContext.AuthContextValue };
    const realAuth = auth.useAuth;
    const useAuth = jest.spyOn(auth, 'useAuth').mockImplementation(() => ({
      ...realAuth(),
      isAuthenticated: true,
      logout: async () => {},
    }));
    restore = [() => os.restore(), () => useAuth.mockRestore()];
    mockShowToast.mockClear();
    function Reader() {
      const [visible, setVisible] = useState(true);
      return <HamburgerMenu visible={visible} onClose={() => setVisible(false)} />;
    }
    render(
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider>
          <ThemeProvider>
            <Reader />
          </ThemeProvider>
        </AuthProvider>
      </QueryClientProvider>
    );
    await waitFor(() => expect(menuWindow().props.visible).toBe(true));

    const frames: FrameRequestCallback[] = [];
    const raf = jest.spyOn(global, 'requestAnimationFrame').mockImplementation((frame) => {
      frames.push(frame);
      return frames.length;
    });
    restore.push(() => raf.mockRestore());
    await act(async () => {
      fireEvent.press(screen.getByTestId('menu-item-logout'));
    });

    expect(screen.UNSAFE_queryAllByType(StatusBar)).toHaveLength(0);
    expect(mockShowToast).not.toHaveBeenCalled();
    // The menu slides away first; the message follows once it has gone.
    raf.mockRestore();
    act(() => {
      for (const frame of frames.splice(0)) frame(0);
    });
    await waitFor(
      () =>
        expect(mockShowToast).toHaveBeenCalledWith('You have been logged out successfully.', {
          kind: 'success',
        }),
      { timeout: 3000 }
    );
    expect(menuWindow().props.visible).toBe(false);
  });
});
