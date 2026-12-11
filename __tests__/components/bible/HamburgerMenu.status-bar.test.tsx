import { render, screen, waitFor } from '@testing-library/react-native';
import { StatusBar } from 'expo-status-bar';
import { Modal, Platform } from 'react-native';
import { HamburgerMenu } from '@/components/bible/HamburgerMenu';
import { AuthProvider } from '@/contexts/AuthContext';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { colors } from '@/theme/tokens';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), back: jest.fn() } }));

jest.mock('@expo/vector-icons', () => ({ Ionicons: 'Ionicons' }));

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
    <AuthProvider>
      <ThemeProvider>
        <HamburgerMenu visible onClose={() => {}} />
      </ThemeProvider>
    </AuthProvider>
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

  it('on iOS, where the panel starts below the status bar, keeps light icons over the dark backdrop', () => {
    expect(openMenu('ios', 'light')).toBe('light');
    expect(menuWindow().props.visible).toBe(true);
  });

  it('on Android, sets the style before the menu window opens, since the window copies it once', async () => {
    openMenu('android', 'light');
    expect(menuWindow().props.visible).toBe(false);
    await waitFor(() => expect(menuWindow().props.visible).toBe(true));
  });
});
