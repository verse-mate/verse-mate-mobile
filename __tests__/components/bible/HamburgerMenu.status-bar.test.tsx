import { render, screen } from '@testing-library/react-native';
import { StatusBar } from 'expo-status-bar';
import { HamburgerMenu } from '@/components/bible/HamburgerMenu';
import { AuthProvider } from '@/contexts/AuthContext';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { colors } from '@/theme/tokens';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), back: jest.fn() } }));

jest.mock('@expo/vector-icons', () => ({ Ionicons: 'Ionicons' }));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

function openMenu(scheme: 'light' | 'dark') {
  const themeModule = jest.requireMock('@/contexts/ThemeContext');
  const theme = themeModule.useTheme();
  jest
    .spyOn(themeModule, 'useTheme')
    .mockReturnValue({ ...theme, mode: scheme, colors: colors[scheme] });
  render(
    <AuthProvider>
      <ThemeProvider>
        <HamburgerMenu visible onClose={() => {}} />
      </ThemeProvider>
    </AuthProvider>
  );
  return screen.UNSAFE_getByType(StatusBar).props.style;
}

describe('HamburgerMenu status bar', () => {
  afterEach(() => jest.restoreAllMocks());

  it('draws dark icons over the light panel in the light theme', () => {
    expect(openMenu('light')).toBe('dark');
  });

  it('draws light icons over the dark panel in the dark theme', () => {
    expect(openMenu('dark')).toBe('light');
  });
});
