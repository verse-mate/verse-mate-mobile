import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { HamburgerMenu } from '@/components/bible/HamburgerMenu';
import { AuthProvider } from '@/contexts/AuthContext';
import { ThemeProvider } from '@/contexts/ThemeContext';

type Timing = (toValue: number, config: unknown, callback?: (finished: boolean) => void) => number;
const finishAtOnce: Timing = (toValue, _config, callback) => {
  callback?.(true);
  return toValue;
};
let mockTiming: Timing = finishAtOnce;
jest.mock('react-native-reanimated', () => {
  const actual = jest.requireActual('react-native-reanimated');
  return {
    __esModule: true,
    ...actual,
    default: actual.default,
    withTiming: (toValue: number, config: unknown, callback?: (finished: boolean) => void) =>
      mockTiming(toValue, config, callback),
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

const menu = (visible: boolean) => (
  <QueryClientProvider client={new QueryClient()}>
    <AuthProvider>
      <ThemeProvider>
        <HamburgerMenu visible={visible} onClose={jest.fn()} />
      </ThemeProvider>
    </AuthProvider>
  </QueryClientProvider>
);

describe('HamburgerMenu reopened while it is still closing', () => {
  it('forgets the Log In it was about to open, so a later close does not open it', async () => {
    const heldBack: ((finished: boolean) => void)[] = [];
    mockTiming = (toValue, _config, callback) => {
      if (toValue === 0 && callback) heldBack.push(callback);
      else callback?.(true);
      return toValue;
    };

    const view = render(menu(true));
    await act(async () => {
      fireEvent.press(await screen.findByTestId('menu-item-login'));
    });
    view.rerender(menu(false));
    view.rerender(menu(true));
    await act(async () => {
      for (const interrupted of heldBack) interrupted(false);
    });

    mockTiming = finishAtOnce;
    view.rerender(menu(false));
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));

    expect(router.push).not.toHaveBeenCalled();
  });
});
