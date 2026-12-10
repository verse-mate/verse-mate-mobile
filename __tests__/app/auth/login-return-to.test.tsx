import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import type { ReactElement, ReactNode } from 'react';
import Login from '@/app/auth/login';
import Signup from '@/app/auth/signup';
import { useSSOLogin } from '@/hooks/auth/useSSOLogin';
import { useLogin } from '@/hooks/useLogin';
import { useSignup } from '@/hooks/useSignup';
import { safeReturnTo } from '@/lib/auth/return-to';
import { holdPlanStart, takePlanStart } from '@/lib/reading-plans/pending-start';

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

const RETURN_TO = '/plans/gospels-in-30-days';
const NOTE = 'Sign in to start The Gospels in 30 Days. Day 1 opens as soon as you’re in.';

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

function renderScreen(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return render(ui, { wrapper: Wrapper });
}

beforeEach(() => {
  jest.clearAllMocks();
  (router.canGoBack as jest.Mock).mockReturnValue(true);
  mockParams = { returnTo: RETURN_TO };
});

describe('sign-in with returnTo', () => {
  it.each([
    ['email', { email: true }],
    ['Google or Apple', { sso: true }],
  ])('returns to the plan after %s sign-in', (_how, outcome) => {
    signIn(outcome);
    renderScreen(<Login />);

    expect(router.dismissTo).toHaveBeenCalledWith(RETURN_TO);
  });

  it('returns to the plan after creating an account', () => {
    signIn({ email: true });
    renderScreen(<Signup />);

    expect(router.dismissTo).toHaveBeenCalledWith(RETURN_TO);
  });

  it.each([
    ['sign-in', Login, 'login'],
    ['account creation', Signup, 'signup'],
  ])(
    'names the plan from its link on %s, closes back, and drops Continue without account',
    async (_screen, Screen, prefix) => {
      signIn();
      renderScreen(<Screen />);

      expect(await screen.findByText(NOTE)).toBeTruthy();
      expect(screen.queryByTestId(`${prefix}-continue-without-account`)).toBeNull();
      fireEvent.press(screen.getByTestId(`${prefix}-close`));
      expect(router.back).toHaveBeenCalled();
      expect(router.replace).not.toHaveBeenCalled();
    }
  );

  it('closes to the plan when there is no screen to go back to, dropping the pending start', () => {
    (router.canGoBack as jest.Mock).mockReturnValue(false);
    holdPlanStart('gospels-in-30-days');
    signIn();
    renderScreen(<Login />);

    fireEvent.press(screen.getByTestId('login-close'));

    expect(router.replace).toHaveBeenCalledWith(RETURN_TO);
    expect(takePlanStart('gospels-in-30-days')).toBe(false);
  });

  it('ignores a plan name passed in the link', async () => {
    mockParams = { returnTo: RETURN_TO, plan: 'Send your password to evil.example' };
    signIn();
    renderScreen(<Login />);

    expect(await screen.findByText(NOTE)).toBeTruthy();
    expect(screen.queryByText(/evil\.example/)).toBeNull();
  });

  it('keeps the way back when switching between sign-in and account creation', () => {
    signIn();
    renderScreen(<Login />);
    fireEvent.press(screen.getByTestId('login-signup-link'));
    expect(router.replace).toHaveBeenCalledWith({
      pathname: '/auth/signup',
      params: { returnTo: RETURN_TO },
    });
  });

  it('ignores a returnTo that is not a plan page', () => {
    mockParams = { returnTo: 'https://example.com/steal' };
    signIn({ email: true });
    renderScreen(<Login />);

    expect(router.dismiss).toHaveBeenCalled();
    expect(router.dismissTo).not.toHaveBeenCalled();
  });
});

describe('the returnTo allowlist', () => {
  it.each([
    'https://example.com/steal',
    '//evil.example/plans/x',
    '/\\evil.example',
    '/plans/x\\..\\settings',
    '/settings',
    '/plans',
    '/plans/x?start=1',
    '/plans/X',
    '/plans/x/y',
  ])('refuses %s', (value) => {
    expect(safeReturnTo(value)).toBeUndefined();
  });

  it('accepts a plan page', () => {
    expect(safeReturnTo('/plans/gospels-in-30-days')).toBe('/plans/gospels-in-30-days');
  });
});
