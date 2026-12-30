import '../../mocks/analytics-key';

import AsyncStorage from '@react-native-async-storage/async-storage';
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { HttpResponse, http } from 'msw';
import type { ReactNode } from 'react';
import { Linking } from 'react-native';
import InvitationScreen from '@/app/join/[code]';
import { AppErrorBoundary } from '@/components/AppErrorBoundary';
import { PlanProgressProvider } from '@/hooks/reading-plans/use-plan-progress';
import { AppPostHogProvider, getPostHogInstance } from '@/lib/analytics/posthog-provider';
import { onMutationError, onQueryError } from '@/lib/analytics/react-query-error-tracking';
import { setupClientInterceptors } from '@/lib/api/client-interceptors';
import { initI18n } from '@/lib/i18n';
import { noteReadOnThePage } from '@/lib/plan-groups/opened-invitations';
import {
  mockFriend,
  mockGroupsServer,
  openMockGroup,
  resetMockPlanGroups,
  shareMockRun,
} from '../../mocks/handlers/plan-groups.handlers';
import { openMockRun, resetMockReadingPlans } from '../../mocks/handlers/reading-plans.handlers';
import { LAST_DAY, SLUG, TODAY } from '../../mocks/plan-app';
import { server } from '../../mocks/server';

const INVITATION = 'http://localhost:4000/plan-groups/invitations/:code';

let mockCode = '';

jest.unmock('posthog-react-native');
jest.mock('expo-router', () => ({
  useIsFocused: () => true,
  useFocusEffect: jest.fn(),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => true) },
  useLocalSearchParams: () => ({ code: mockCode }),
}));
jest.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user-1' }, isAuthenticated: true, isLoading: false }),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

type Sent = { event: string; properties: Record<string, unknown> };

let bodies: string[] = [];
const clients = new Set<ReturnType<typeof getPostHogInstance>>();
/** What this app added to the events of a name; the client's own properties start with a $ */
const named = (name: string) =>
  bodies
    .flatMap((body): Sent[] => JSON.parse(body).batch ?? [])
    .filter(({ event }) => event === name)
    .map(({ properties }) =>
      Object.fromEntries(
        Object.entries(properties).filter(([key]) => !key.startsWith('$') && key !== 'platform')
      )
    );
const everythingSent = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    await getPostHogInstance()?.flush();
  });

function start(children: ReactNode = <InvitationScreen />) {
  const client = new QueryClient({
    queryCache: new QueryCache({ onError: onQueryError }),
    mutationCache: new MutationCache({ onError: onMutationError }),
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity },
      mutations: { retry: false, gcTime: Infinity },
    },
  });
  const view = render(
    <AppPostHogProvider>
      <AppErrorBoundary>
        <QueryClientProvider client={client}>
          <PlanProgressProvider today={() => TODAY}>{children}</PlanProgressProvider>
        </QueryClientProvider>
      </AppErrorBoundary>
    </AppPostHogProvider>
  );
  clients.add(getPostHogInstance());
  return view;
}

const theirs = () => {
  const group = openMockGroup(SLUG, TODAY, [mockFriend('Bruno'), mockFriend('Clara')]);
  mockCode = group.code;
  jest
    .spyOn(Linking, 'getInitialURL')
    .mockResolvedValue(`https://app.versemate.org/join/${group.code}?utm_source=whatsapp`);
  return group;
};

const expectNothingPrivate = () => {
  const everything = bodies.join('\n');
  expect(everything).not.toContain(mockCode);
  expect(everything).not.toMatch(/Bruno|Clara/);
};

beforeAll(async () => {
  await initI18n();
  setupClientInterceptors();
  const toTheServer = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    if (!String(input).startsWith('https://analytics.test')) return toTheServer(input, init);
    bodies.push(String(init?.body ?? '{}'));
    return Response.json({ status: 1 });
  }) as typeof fetch;
});

afterEach(async () => {
  await Promise.all([...clients].map((client) => client?.shutdown()));
  clients.clear();
});

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  resetMockReadingPlans();
  resetMockPlanGroups();
  bodies = [];
});

const join = async () => {
  fireEvent.press(await screen.findByTestId('invitation-join'));
  await waitFor(() => expect(router.replace).toHaveBeenCalled());
};

describe('what analytics is sent about an invitation', () => {
  it('has one event for opening it and one for joining, and never the code or a name', async () => {
    mockGroupsServer.newAccount = true;
    theirs();
    start();
    await join();
    await everythingSent();

    expect(named('PLAN_INVITATION_OPENED')).toEqual([{ slug: SLUG, where: 'app' }]);
    expect(named('READING_PLAN_STARTED')).toEqual([{ slug: SLUG, duration: LAST_DAY }]);
    expect(named('PLAN_GROUP_JOINED')).toEqual([{ slug: SLUG, new_account: true }]);
    expect(named('Application Opened')).toEqual([
      { url: 'https://app.versemate.org/join?utm_source=whatsapp' },
    ]);
    expectNothingPrivate();
  });

  it('counts a link once on this device, also when it was read on the page first', async () => {
    const { code } = theirs();
    start().unmount();
    const again = start();
    await screen.findByTestId('invitation-join');
    await everythingSent();
    expect(named('PLAN_INVITATION_OPENED')).toHaveLength(1);
    again.unmount();

    const other = openMockGroup(SLUG, TODAY, [mockFriend('Davi')]);
    mockCode = other.code;
    noteReadOnThePage(`https://mobile.versemate.org/join/${other.code}?via=page`);
    noteReadOnThePage(`https://mobile.versemate.org/join/${code}`);
    start();
    await screen.findByTestId('invitation-join');
    await everythingSent();
    expect(named('PLAN_INVITATION_OPENED')).toHaveLength(1);
  });

  it('does not count a reader who was already in it as joining', async () => {
    const { group } = shareMockRun('user-1', SLUG, TODAY, [mockFriend('Bruno')], 'friend-bruno');
    mockCode = group.code;
    start();
    await waitFor(() => expect(router.replace).toHaveBeenCalled());
    await everythingSent();
    expect(named('PLAN_GROUP_JOINED')).toEqual([]);
    expect(named('READING_PLAN_STARTED')).toEqual([]);
  });

  it('does not count a plan the reader was already following as started', async () => {
    openMockRun('user-1', SLUG, TODAY);
    theirs();
    start();
    await join();
    await everythingSent();
    expect(named('PLAN_GROUP_JOINED')).toEqual([{ slug: SLUG, new_account: false }]);
    expect(named('READING_PLAN_STARTED')).toEqual([]);
  });

  it('keeps the code out of the reports of a failure and of a crash', async () => {
    theirs();
    const failed = () => HttpResponse.json({ error: 'INTERNAL', message: '' }, { status: 500 });
    server.use(http.get(INVITATION, failed));
    const failing = start();
    await screen.findByRole('button', { name: 'Retry' });
    await everythingSent();
    expect(named('$exception').length).toBeGreaterThan(0);
    failing.unmount();

    jest.spyOn(console, 'error').mockImplementation(() => {});
    const Crash = () => {
      throw new Error(`No screen for /join/${mockCode}`);
    };
    start(<Crash />);
    await everythingSent();
    expect(named('$exception').length).toBeGreaterThan(1);
    expect(bodies.join()).toContain('No screen for /join');
    expect(bodies.join()).toContain('/plan-groups/invitations/:code');
    expectNothingPrivate();
  });
});
