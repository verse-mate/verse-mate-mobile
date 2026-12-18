import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react-native';
import { HamburgerMenu } from '@/components/bible/HamburgerMenu';
import { AuthProvider } from '@/contexts/AuthContext';
import { ThemeProvider } from '@/contexts/ThemeContext';

const mockIsFocused = jest.fn(() => true);
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn() },
  useIsFocused: () => mockIsFocused(),
}));

jest.mock('@/contexts/ToastContext', () => ({
  useToast: () => ({ showToast: jest.fn(), hideToast: jest.fn() }),
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

const renderMenu = (onClose: () => void, visible = true) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AuthProvider>
        <ThemeProvider>
          <HamburgerMenu visible={visible} onClose={onClose} />
        </ThemeProvider>
      </AuthProvider>
    </QueryClientProvider>
  );

describe('HamburgerMenu while another screen covers the reader', () => {
  it('closes again when it is opened while Log In is being pushed over the reader', () => {
    mockIsFocused.mockReturnValue(false);
    const onClose = jest.fn();
    renderMenu(onClose);
    expect(onClose).toHaveBeenCalled();
  });

  it('stays open on the reader itself', () => {
    mockIsFocused.mockReturnValue(true);
    const onClose = jest.fn();
    renderMenu(onClose);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('leaves a closed menu alone while the reader is covered', () => {
    mockIsFocused.mockReturnValue(false);
    const onClose = jest.fn();
    renderMenu(onClose, false);
    expect(onClose).not.toHaveBeenCalled();
  });
});
