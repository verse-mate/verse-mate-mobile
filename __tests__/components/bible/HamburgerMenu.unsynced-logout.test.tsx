import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Alert } from 'react-native';
import { HamburgerMenu } from '@/components/bible/HamburgerMenu';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { getUnsyncedSummary } from '@/services/offline';

jest.mock('react-native-reanimated', () => {
  const actual = jest.requireActual('react-native-reanimated');
  return {
    __esModule: true,
    ...actual,
    default: actual.default,
    withTiming: (toValue: number, _config: unknown, callback?: (finished: boolean) => void) => {
      callback?.(true);
      return toValue;
    },
  };
});
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn() },
  useIsFocused: () => true,
}));
jest.mock('@/contexts/ToastContext', () => ({
  useToast: () => ({ showToast: jest.fn(), hideToast: jest.fn() }),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
const mockLogout = jest.fn();
jest.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    isAuthenticated: true,
    user: { id: 'u1', firstName: 'Ana', email: 'ana@example.com' },
    logout: mockLogout,
  }),
}));
jest.mock('@/services/offline', () => ({
  ...jest.requireActual('@/services/offline'),
  getUnsyncedSummary: jest.fn(),
}));

const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
type Button = { text: string; onPress?: () => unknown };

const client = new QueryClient();
const menu = (visible: boolean, onClose: () => void) => (
  <QueryClientProvider client={client}>
    <ThemeProvider>
      <HamburgerMenu visible={visible} onClose={onClose} />
    </ThemeProvider>
  </QueryClientProvider>
);

beforeEach(() => jest.clearAllMocks());

describe('HamburgerMenu log out with unsaved changes', () => {
  it('Review closes the menu and opens the list without logging out', async () => {
    (getUnsyncedSummary as jest.Mock).mockResolvedValue({ entries: [], waiting: 2 });
    const onClose = jest.fn();
    const view = render(menu(true, onClose));

    await act(async () => {
      fireEvent.press(await screen.findByTestId('menu-item-logout'));
    });
    await waitFor(() => expect(alertSpy).toHaveBeenCalled());
    const buttons = alertSpy.mock.calls[0][2] as Button[];
    await act(async () => {
      await buttons.find((b) => b.text === 'Review changes')?.onPress?.();
    });

    expect(onClose).toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
    view.rerender(menu(false, onClose));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/unsynced-changes'));
    expect(mockLogout).not.toHaveBeenCalled();
  });

  it('logs out at once when nothing is unsaved', async () => {
    (getUnsyncedSummary as jest.Mock).mockResolvedValue({ entries: [], waiting: 0 });
    render(menu(true, jest.fn()));

    await act(async () => {
      fireEvent.press(await screen.findByTestId('menu-item-logout'));
    });

    await waitFor(() => expect(mockLogout).toHaveBeenCalled());
    expect(alertSpy).not.toHaveBeenCalled();
  });
});
