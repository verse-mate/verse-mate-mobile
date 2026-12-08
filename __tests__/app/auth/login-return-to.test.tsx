import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import Login from '@/app/auth/login';
import Signup from '@/app/auth/signup';
import { useSSOLogin } from '@/hooks/auth/useSSOLogin';
import { useLogin } from '@/hooks/useLogin';
import { useSignup } from '@/hooks/useSignup';

let mockParams: Record<string, string | undefined> = {};

jest.mock('expo-router', () => ({
  router: {
    push: jest.fn(),
    replace: jest.fn(),
    dismiss: jest.fn(),
    dismissTo: jest.fn(),
    back: jest.fn(),
    canGoBack: jest.fn(() => true),
  },
  useLocalSearchParams: () => mockParams,
}));

jest.mock('@/hooks/useLogin');
jest.mock('@/hooks/useSignup');
jest.mock('@/hooks/auth/useSSOLogin');

jest.mock('@react-native-google-signin/google-signin', () => ({
  GoogleSignin: { configure: jest.fn() },
  statusCodes: {},
}));

jest.mock('expo-apple-authentication', () => ({
  isAvailableAsync: jest.fn().mockResolvedValue(false),
  AppleAuthenticationScope: { FULL_NAME: 0, EMAIL: 1 },
}));

const RETURN_TO = '/plans/gospels-in-30-days?start=1';

function signIn({ email = false, sso = false } = {}) {
  const result = { mutate: jest.fn(), isPending: false, error: null, isSuccess: email };
  (useLogin as jest.Mock).mockReturnValue(result);
  (useSignup as jest.Mock).mockReturnValue(result);
  (useSSOLogin as jest.Mock).mockReturnValue({
    signInWithGoogle: jest.fn(),
    signInWithApple: jest.fn(),
    isGoogleLoading: false,
    isAppleLoading: false,
    error: null,
    resetError: jest.fn(),
    isSuccess: sso,
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = { returnTo: RETURN_TO, plan: 'The Gospels in 30 Days' };
});

describe('sign-in with returnTo', () => {
  it.each([
    ['email', { email: true }],
    ['Google or Apple', { sso: true }],
  ])('returns to the pending start after %s sign-in', (_how, outcome) => {
    signIn(outcome);
    render(<Login />);

    expect(router.dismissTo).toHaveBeenCalledWith(RETURN_TO);
  });

  it('returns to the pending start after creating an account', () => {
    signIn({ email: true });
    render(<Signup />);

    expect(router.dismissTo).toHaveBeenCalledWith(RETURN_TO);
  });

  it('names the plan, closes without going anywhere, and drops Continue without account', () => {
    signIn();
    render(<Login />);

    expect(
      screen.getByText('Sign in to start The Gospels in 30 Days. Day 1 opens as soon as you’re in.')
    ).toBeTruthy();
    expect(screen.queryByTestId('login-continue-without-account')).toBeNull();
    fireEvent.press(screen.getByTestId('login-close'));
    expect(router.back).toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('keeps the pending start when switching between sign-in and account creation', () => {
    signIn();
    render(<Login />);
    fireEvent.press(screen.getByTestId('login-signup-link'));
    expect(router.replace).toHaveBeenCalledWith({
      pathname: '/auth/signup',
      params: { returnTo: RETURN_TO, plan: 'The Gospels in 30 Days' },
    });
  });

  it('ignores a returnTo that is not a path inside the app', () => {
    mockParams = { returnTo: 'https://example.com/steal' };
    signIn({ email: true });
    render(<Login />);

    expect(router.dismiss).toHaveBeenCalled();
    expect(router.dismissTo).not.toHaveBeenCalled();
  });
});
