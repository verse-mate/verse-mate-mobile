/**
 * Login Screen Tests
 *
 * Focused tests for login screen functionality:
 * - Form submission flow
 * - Navigation to signup
 * - Continue without account
 */

import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Keyboard, Platform, ScrollView, TextInput } from 'react-native';
import Login from '@/app/auth/login';
import { useLogin } from '@/hooks/useLogin';

// Mock dependencies
jest.mock('expo-router', () => ({
  router: {
    push: jest.fn(),
    replace: jest.fn(),
    dismiss: jest.fn(),
    canGoBack: jest.fn(() => true),
  },
  useRouter: () => ({
    push: jest.fn(),
    replace: jest.fn(),
    dismiss: jest.fn(),
    canGoBack: jest.fn(() => true),
  }),
  useLocalSearchParams: () => ({}),
}));

jest.mock('@/hooks/useLogin');

// Mock SSO dependencies
jest.mock('@react-native-google-signin/google-signin', () => ({
  GoogleSignin: {
    configure: jest.fn(),
    hasPlayServices: jest.fn().mockResolvedValue(true),
    signIn: jest.fn().mockResolvedValue({ data: { idToken: 'mock-id-token' } }),
  },
  statusCodes: {
    SIGN_IN_CANCELLED: 'SIGN_IN_CANCELLED',
    IN_PROGRESS: 'IN_PROGRESS',
    PLAY_SERVICES_NOT_AVAILABLE: 'PLAY_SERVICES_NOT_AVAILABLE',
  },
}));

jest.mock('expo-apple-authentication', () => ({
  signInAsync: jest.fn(),
  isAvailableAsync: jest.fn().mockResolvedValue(false),
  AppleAuthenticationScope: {
    FULL_NAME: 0,
    EMAIL: 1,
  },
}));

jest.mock('@/hooks/auth/useSSOLogin', () => ({
  useSSOLogin: () => ({
    signInWithGoogle: jest.fn(),
    signInWithApple: jest.fn(),
    isGoogleLoading: false,
    isAppleLoading: false,
    error: null,
    resetError: jest.fn(),
  }),
}));

describe('Login Screen', () => {
  const mockLogin = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    (useLogin as jest.Mock).mockReturnValue({
      mutate: mockLogin,
      isPending: false,
      error: null,
      isSuccess: false,
    });
  });

  it('renders login form with all fields', () => {
    render(<Login />);

    expect(screen.getByText('Welcome back')).toBeTruthy();
    expect(screen.getByText('Log in to your account')).toBeTruthy();
    expect(screen.getByTestId('login-email')).toBeTruthy();
    expect(screen.getByTestId('login-password')).toBeTruthy();
    expect(screen.getByTestId('login-submit')).toBeTruthy();
  });

  it('submits form with valid data', async () => {
    render(<Login />);

    // Fill in form
    fireEvent.changeText(screen.getByTestId('login-email'), 'john@example.com');
    fireEvent.changeText(screen.getByTestId('login-password'), 'password123');

    // Submit form
    fireEvent.press(screen.getByTestId('login-submit'));

    await waitFor(() => {
      expect(mockLogin).toHaveBeenCalledWith({
        body: {
          email: 'john@example.com',
          password: 'password123',
        },
      });
    });
  });

  it('submits from the keyboard once the password is typed', async () => {
    render(<Login />);

    fireEvent.changeText(screen.getByTestId('login-email'), 'john@example.com');
    fireEvent.changeText(screen.getByTestId('login-password'), 'password123');
    fireEvent(screen.getByTestId('login-password'), 'submitEditing');

    await waitFor(() => {
      expect(mockLogin).toHaveBeenCalledWith({
        body: { email: 'john@example.com', password: 'password123' },
      });
    });
  });

  describe('with the keyboard', () => {
    const listeners: Record<string, () => void> = {};
    let focused: ReturnType<typeof TextInput.State.currentlyFocusedInput>;

    beforeEach(() => {
      focused = undefined;
      jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => {});
      jest.spyOn(ScrollView.prototype, 'getInnerViewRef').mockReturnValue({} as never);
      jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockImplementation(() => focused);
      jest.spyOn(Keyboard, 'addListener').mockImplementation(((
        event: string,
        listener: () => void
      ) => {
        listeners[event] = listener;
        return { remove: jest.fn() };
      }) as never);
    });

    afterEach(() => jest.restoreAllMocks());

    const keyboardShrinksScreen = () => {
      const scroll = screen.getByTestId('auth-scroll');
      fireEvent(scroll, 'contentSizeChange', 390, 1000);
      fireEvent(scroll, 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 400 } },
      });
    };

    it.each(['ios', 'android'] as const)(
      'scrolls the Log In button into sight once the keyboard comes up on %s',
      (os) => {
        const platform = jest.replaceProperty(Platform, 'OS', os);
        render(<Login />);

        listeners[os === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow']();
        keyboardShrinksScreen();

        expect(ScrollView.prototype.scrollTo).toHaveBeenCalledWith({ y: 600 });
        platform.restore();
      }
    );

    it('stops short of the end when going further would hide the field being typed in', () => {
      focused = {
        measureLayout: (_relativeTo: unknown, onSuccess: (x: number, y: number) => void) =>
          onSuccess(0, 300),
      } as never;
      render(<Login />);

      listeners.keyboardWillShow?.();
      listeners.keyboardDidShow?.();
      keyboardShrinksScreen();

      expect(ScrollView.prototype.scrollTo).toHaveBeenCalledWith({ y: 268 });
    });

    it('leaves the scroll alone when the layout changes without the keyboard', () => {
      render(<Login />);
      keyboardShrinksScreen();
      expect(ScrollView.prototype.scrollTo).not.toHaveBeenCalled();
    });
  });

  it('does not send the login again from the keyboard while one is under way', () => {
    (useLogin as jest.Mock).mockReturnValue({
      mutate: mockLogin,
      isPending: true,
      error: null,
      isSuccess: false,
    });
    render(<Login />);

    fireEvent.changeText(screen.getByTestId('login-email'), 'john@example.com');
    fireEvent.changeText(screen.getByTestId('login-password'), 'password123');
    fireEvent(screen.getByTestId('login-password'), 'submitEditing');

    expect(mockLogin).not.toHaveBeenCalled();
  });

  it('navigates to signup when create account link is pressed', () => {
    render(<Login />);

    const signupLink = screen.getByTestId('login-signup-link');
    fireEvent.press(signupLink);

    expect(router.replace).toHaveBeenCalledWith('/auth/signup');
  });

  it('dismisses modal when continue without account is pressed', () => {
    render(<Login />);

    const continueLink = screen.getByTestId('login-continue-without-account');
    fireEvent.press(continueLink);

    expect(router.dismiss).toHaveBeenCalled();
  });
});
