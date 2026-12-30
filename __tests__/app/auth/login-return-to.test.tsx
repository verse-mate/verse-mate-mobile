import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import type { ReactElement, ReactNode } from 'react';
import Login from '@/app/auth/login';
import Signup from '@/app/auth/signup';
import { useSSOLogin } from '@/hooks/auth/useSSOLogin';
import { useLogin } from '@/hooks/useLogin';
import { useSignup } from '@/hooks/useSignup';
import { watchRecorder } from '@/lib/analytics/recording';
import { safeReturnTo } from '@/lib/auth/return-to';
import { initI18n } from '@/lib/i18n';
import {
  holdJoin,
  holdPlanStart,
  takeJoin,
  takePlanStart,
} from '@/lib/reading-plans/pending-start';
import {
  mockFriend,
  openMockGroup,
  resetMockPlanGroups,
} from '../../mocks/handlers/plan-groups.handlers';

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

describe('sign-in from an invitation', () => {
  const HOPE = 'The Gospels in 30 Days';

  const invitedBy = (firstName: string | null) => {
    resetMockPlanGroups();
    const host = mockFriend('Bruno', { first_name: firstName });
    const { code } = openMockGroup('gospels-in-30-days', '2026-12-08', [host]);
    mockParams = { returnTo: `/join/${code}` };
    return code;
  };

  beforeAll(async () => {
    await initI18n();
  });

  it('names whose plan it is, with creating an account as its own button', async () => {
    invitedBy('Bruno');
    signIn();
    renderScreen(<Login />);

    expect(await screen.findByText('Join Bruno’s plan')).toBeTruthy();
    expect(screen.getByText('Log in, or create a free account')).toBeTruthy();
    expect(
      screen.getByText(`You’re in Bruno’s plan of ${HOPE} as soon as you’re signed in.`)
    ).toBeTruthy();
    expect(screen.queryByTestId('login-continue-without-account')).toBeNull();
    fireEvent.press(screen.getByRole('button', { name: 'Create New Account' }));
    expect(router.replace).toHaveBeenCalledWith({
      pathname: '/auth/signup',
      params: { returnTo: mockParams.returnTo },
    });
  });

  it('says the same while the account is created', async () => {
    invitedBy('Bruno');
    signIn();
    renderScreen(<Signup />);

    expect(
      await screen.findByText(`You’re in Bruno’s plan of ${HOPE} as soon as you’re signed in.`)
    ).toBeTruthy();
  });

  it.each<[string, () => ReactNode, string | null, boolean]>([
    ['shows the host’s name', Login, 'Bruno', true],
    ['creates an account and shows the host’s name', Signup, 'Bruno', true],
    ['has no name to show', Login, null, false],
  ])('stops the screen recording only while it %s', async (_what, Screen, name, stops) => {
    const recorder = {
      isSessionReplayActive: async () => true,
      onFeatureFlags: () => () => {},
      startSessionRecording: jest.fn(async () => {}),
      stopSessionRecording: jest.fn(async () => {}),
    };
    const forget = watchRecorder(recorder);
    invitedBy(name);
    signIn();
    renderScreen(<Screen />);

    await screen.findByText(/as soon as you’re signed in/);
    expect(recorder.stopSessionRecording.mock.calls.length > 0).toBe(stops);
    forget();
  });

  it('names nobody when the host’s name is hidden', async () => {
    invitedBy(null);
    signIn();
    renderScreen(<Login />);

    expect(await screen.findByText('Join the plan')).toBeTruthy();
    expect(
      screen.getByText(`You’re in the shared plan of ${HOPE} as soon as you’re signed in.`)
    ).toBeTruthy();
  });

  it.each([
    ['signing in', Login],
    ['creating an account', Signup],
  ])('returns to the invitation after %s', (_how, Screen) => {
    const code = invitedBy('Bruno');
    signIn({ email: true });
    renderScreen(<Screen />);

    expect(router.dismissTo).toHaveBeenCalledWith(`/join/${code}`);
  });

  it('joins nothing once it is closed', () => {
    const code = invitedBy('Bruno');
    holdJoin(code);
    signIn();
    renderScreen(<Login />);
    fireEvent.press(screen.getByTestId('login-close'));

    expect(router.back).toHaveBeenCalled();
    expect(takeJoin(code)).toBe(false);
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
