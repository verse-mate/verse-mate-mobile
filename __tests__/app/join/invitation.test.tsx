import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { HttpResponse, http } from 'msw';
import InvitationScreen from '@/app/join/[code]';
import { useAuth } from '@/contexts/AuthContext';
import { PlanProgressProvider } from '@/hooks/reading-plans/use-plan-progress';
import { initI18n } from '@/lib/i18n';
import { dropHeld } from '@/lib/reading-plans/pending-start';
import { apiPlanProgressStore } from '@/lib/reading-plans/progress-store';
import { planKeys } from '@/lib/reading-plans/query-keys';
import {
  mockFriend,
  mockGroupsServer,
  openMockGroup,
  resetMockPlanGroups,
  shareMockRun,
} from '../../mocks/handlers/plan-groups.handlers';
import {
  activeMockRun,
  MOCK_ACCOUNT,
  openMockRun,
  resetMockReadingPlans,
} from '../../mocks/handlers/reading-plans.handlers';
import { PLAN, read, SLUG, TODAY } from '../../mocks/plan-app';
import { server } from '../../mocks/server';

const JOIN = 'http://localhost:4000/plan-groups/invitations/:code/join';
const INVITATION = 'http://localhost:4000/plan-groups/invitations/:code';

const LIST = 'http://localhost:4000/reading-plans/me';

let mockCode = '';
let mockIsHere = true;
const mockFocused = new Set<() => void>();

jest.mock('expo-router', () => ({
  useIsFocused: () => mockIsHere,
  useFocusEffect: (effect: () => void) => {
    const { useEffect, useRef } = jest.requireActual<typeof import('react')>('react');
    const latest = useRef(effect);
    latest.current = effect;
    useEffect(() => {
      const focus = () => latest.current();
      focus();
      mockFocused.add(focus);
      return () => {
        mockFocused.delete(focus);
      };
    }, []);
  },
  router: {
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
    canGoBack: jest.fn(() => true),
  },
  useLocalSearchParams: () => ({ code: mockCode }),
}));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: jest.fn() }));
jest.mock('@/lib/analytics/analytics', () => ({ analytics: { track: jest.fn() } }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

const signedIn = (value: boolean) =>
  jest.mocked(useAuth).mockReturnValue({
    isAuthenticated: value,
    isLoading: false,
    user: value ? { id: MOCK_ACCOUNT } : null,
  } as ReturnType<typeof useAuth>);

const bruno = () => mockFriend('Bruno');
const joinIt = async () => fireEvent.press(await screen.findByTestId('invitation-join'));
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 300)));

const openedRun = (subscriptionId: string, params = {}) => ({
  pathname: '/plans/run/[subscriptionId]',
  params: { subscriptionId, ...params },
});

const newClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity, staleTime: 5 * 60 * 1000 },
      mutations: { retry: false, gcTime: Infinity },
    },
  });

/** The app as it is after My Plans was open, before something changed without it */
async function knowingMyPlans() {
  const client = newClient();
  await client.prefetchQuery({
    queryKey: planKeys.list(null, TODAY),
    queryFn: () => apiPlanProgressStore.list(TODAY),
  });
  return client;
}

function page(client: QueryClient) {
  const App = ({ visit = 1 }: { visit?: number }) => (
    <QueryClientProvider client={client}>
      <PlanProgressProvider today={() => TODAY}>
        <InvitationScreen key={visit} />
      </PlanProgressProvider>
    </QueryClientProvider>
  );
  const view = render(<App />);
  return {
    ...view,
    again: () => view.rerender(<App />),
    askForMyPlans: () => act(() => client.invalidateQueries({ queryKey: planKeys.me })),
    comeBack: () => view.rerender(<App visit={2} />),
  };
}

function open(group: { code: string }, client = newClient()) {
  mockCode = group.code;
  return page(client);
}

/** People who read together without the reader */
const theirs = (startDate: string, ...others: string[]) =>
  openMockGroup(SLUG, startDate, [bruno(), ...others.map((name) => mockFriend(name))]);

const isIn = (group: { people: { id: string }[] }) =>
  group.people.some(({ id }) => id === MOCK_ACCOUNT);

beforeAll(async () => {
  await initI18n();
});

beforeEach(() => {
  jest.clearAllMocks();
  dropHeld();
  mockIsHere = true;
  resetMockReadingPlans();
  resetMockPlanGroups();
  signedIn(true);
});

describe('the invitation to a shared plan', () => {
  it('says who invites, to what, when, who is in and what the others will see', async () => {
    open(theirs('2026-12-10', 'Clara'));

    expect(await screen.findByText(`Bruno invited you to read ${PLAN}`)).toBeTruthy();
    expect(screen.getByText('30 days, starting Thursday, December 10')).toBeTruthy();
    expect(screen.getByText('Bruno and 1 other are in')).toBeTruthy();
    expect(
      screen.getByText('Your name and picture, the days you finish and your comments')
    ).toBeTruthy();
    expect(screen.getByText('Never your notes, highlights or other plans')).toBeTruthy();
    expect(screen.queryByText(/You need a VerseMate account/)).toBeNull();
  });

  it('says which day it is on once it has started', async () => {
    open(theirs('2026-12-05'));

    expect(await screen.findByText('30 days, started Saturday, December 5')).toBeTruthy();
    expect(screen.getByText('Today is day 4. The days before it aren’t missed.')).toBeTruthy();
    expect(screen.getByText('Bruno is in')).toBeTruthy();
  });

  it('names nobody when the host’s name is hidden', async () => {
    const hidden = mockFriend('Bruno', { first_name: null });
    open(openMockGroup(SLUG, TODAY, [hidden, mockFriend('Clara')]));

    expect(await screen.findByText(`A VerseMate reader invited you to read ${PLAN}`)).toBeTruthy();
    expect(screen.getByText('2 people are in')).toBeTruthy();
  });

  it('puts the reader in the plan on the shared dates, and opens it', async () => {
    const group = theirs('2026-12-05');
    open(group);
    await joinIt();

    await waitFor(() => expect(router.replace).toHaveBeenCalledTimes(1));
    const run = activeMockRun(MOCK_ACCOUNT, SLUG);
    expect(run).toMatchObject({ groupId: group.id, startDate: '2026-12-05' });
    expect(router.replace).toHaveBeenCalledWith(openedRun(run?.subscriptionId ?? ''));
  });

  it('opens the plan at once for a person who is already in it', async () => {
    const { run, group } = shareMockRun(MOCK_ACCOUNT, SLUG, TODAY, [bruno()], 'friend-bruno');
    open(group);

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith(openedRun(run.subscriptionId)));
    expect(screen.queryByTestId('invitation-join')).toBeNull();
  });
});

describe('a person who already reads the plan', () => {
  it('alone is told that the dates move, and keeps what they have read', async () => {
    const { run } = openMockRun(MOCK_ACCOUNT, SLUG, '2026-12-01');
    read(run, 1, 2, 3);
    const group = theirs('2026-12-09');
    open(group);

    expect(await screen.findByText(`You’re already reading ${PLAN}.`)).toBeTruthy();
    expect(isIn(group)).toBe(false);
    await joinIt();
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith(openedRun(run.subscriptionId)));
    expect(run).toMatchObject({ groupId: group.id, startDate: '2026-12-09' });
    expect([...run.ticked.keys()]).toEqual([1, 2, 3]);
  });

  it('with other friends is told to leave them first, and nothing changes', async () => {
    const { run, group: mine } = shareMockRun(MOCK_ACCOUNT, SLUG, TODAY, [mockFriend('Clara')]);
    const group = theirs(TODAY);
    open(group);

    expect(
      await screen.findByText(`You’re already reading ${PLAN} with other friends.`)
    ).toBeTruthy();
    expect(screen.getByText(/^To join Bruno, leave that plan in its settings/)).toBeTruthy();
    expect(screen.queryByTestId('invitation-join')).toBeNull();
    fireEvent.press(screen.getByTestId('invitation-go-to-mine'));
    expect(router.push).toHaveBeenCalledWith(openedRun(run.subscriptionId));
    expect(isIn(group)).toBe(false);
    expect(run.groupId).toBe(mine.id);
  });
});

it('tells a person who started the plan on another phone a moment ago', async () => {
  const { comeBack } = open(theirs(TODAY));
  await screen.findByTestId('invitation-join');
  openMockRun(MOCK_ACCOUNT, SLUG, TODAY);
  comeBack();

  expect(await screen.findByText(`You’re already reading ${PLAN}.`)).toBeTruthy();
});

describe('what the app knew of their plans is out of date', () => {
  it('lets a person who is no longer with their friends decide whether to join these', async () => {
    const { run } = shareMockRun(MOCK_ACCOUNT, SLUG, '2026-12-01', [mockFriend('Clara')]);
    const client = await knowingMyPlans();
    run.groupId = null;
    const group = theirs('2026-12-09');
    server.use(http.get(LIST, () => new Promise<undefined>((late) => setTimeout(late, 100))));
    open(group, client);

    expect(await screen.findByText(`You’re already reading ${PLAN}.`)).toBeTruthy();
    await settle();
    expect(isIn(group)).toBe(false);
    expect(run.startDate).toBe('2026-12-01');
    await joinIt();
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith(openedRun(run.subscriptionId)));
    expect(isIn(group)).toBe(true);
  });

  it('asks a person who signed in to join again, when they started the plan meanwhile', async () => {
    const client = await knowingMyPlans();
    const { run } = openMockRun(MOCK_ACCOUNT, SLUG, '2026-12-01');
    const group = theirs('2026-12-09');
    signedIn(false);
    const view = open(group, client);
    await joinIt();
    signedIn(true);
    view.again();
    await settle();

    expect(screen.getByText(`You’re already reading ${PLAN}.`)).toBeTruthy();
    expect(run.groupId).toBeNull();
  });
});

it('stays where it is when the person joins from somewhere else with it still open behind', async () => {
  const view = open(theirs(TODAY));
  await screen.findByTestId('invitation-join');
  mockIsHere = false;
  view.again();
  shareMockRun(MOCK_ACCOUNT, SLUG, TODAY, [bruno()], 'friend-bruno');
  await view.askForMyPlans();
  await settle();

  expect(router.replace).not.toHaveBeenCalled();
});

it('tells a person who joined other friends on another phone a moment ago', async () => {
  const group = theirs(TODAY);
  open(group);
  await screen.findByTestId('invitation-join');
  shareMockRun(MOCK_ACCOUNT, SLUG, TODAY, [mockFriend('Clara')]);
  await joinIt();

  expect(
    await screen.findByText(`You’re already reading ${PLAN} with other friends.`)
  ).toBeTruthy();
  expect(isIn(group)).toBe(false);
});

describe('an invitation that lets nobody in', () => {
  it('offers the plan on their own when the group is full', async () => {
    open(theirs(TODAY, 'Clara', 'Davi', 'Eva', 'Gil'));

    expect(await screen.findByText('This group is full.')).toBeTruthy();
    expect(screen.queryByText('What the others will see')).toBeNull();
    fireEvent.press(screen.getByTestId('invitation-read-alone'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/plans/[slug]',
      params: { slug: SLUG },
    });
  });

  it('says so when somebody else took the last place first', async () => {
    const group = theirs(TODAY, 'Clara', 'Davi', 'Eva');
    open(group);
    await screen.findByTestId('invitation-join');
    group.people.push(mockFriend('Gil'));
    await joinIt();

    expect(await screen.findByText('This group is full.')).toBeTruthy();
    expect(isIn(group)).toBe(false);
  });

  it('is no longer available for a link that was replaced', async () => {
    open({ code: 'OLD' });

    expect(await screen.findByText('This invitation is no longer available')).toBeTruthy();
    fireEvent.press(screen.getByTestId('invitation-find-plans'));
    expect(router.replace).toHaveBeenCalledWith('/plans');
  });

  it('is no longer available, and says nothing else, when the server lets this person not in', async () => {
    server.use(
      http.post(JOIN, () =>
        HttpResponse.json({ error: 'INVITE_UNAVAILABLE', message: '' }, { status: 404 })
      )
    );
    open(theirs(TODAY));
    await joinIt();

    expect(await screen.findByText('This invitation is no longer available')).toBeTruthy();
    expect(screen.queryByText(/Bruno/)).toBeNull();
  });
});

describe('a phone with a wrong date', () => {
  const wrongDate = () =>
    HttpResponse.json({ error: 'DATE_OUT_OF_RANGE', message: '' }, { status: 400 });

  it('is told so instead of the invitation', async () => {
    server.use(http.get(LIST, wrongDate));
    open(theirs(TODAY));
    expect(await screen.findByText("Check your device's date")).toBeTruthy();
  });

  it('is told so when their plan is shared already', async () => {
    const { group } = shareMockRun(MOCK_ACCOUNT, SLUG, TODAY, [bruno()], 'friend-bruno');
    server.use(http.post(JOIN, wrongDate));
    open(group);
    expect(await screen.findByText("Check your device's date")).toBeTruthy();
  });

  it('is told so when they tap Join, and joins nothing', async () => {
    const group = theirs(TODAY);
    server.use(http.post(JOIN, wrongDate));
    open(group);
    await joinIt();
    expect(
      await screen.findByText(/^Check your device's date\. It doesn't match today/)
    ).toBeTruthy();
    expect(isIn(group)).toBe(false);
  });
});

describe('without the server', () => {
  it('says that joining failed and lets the person try again', async () => {
    const group = theirs(TODAY);
    server.use(http.post(JOIN, () => HttpResponse.error(), { once: true }));
    open(group);
    await joinIt();

    expect(
      await screen.findByText('Couldn’t join. Nothing was changed, so try again.')
    ).toBeTruthy();
    expect(isIn(group)).toBe(false);
    await joinIt();
    await waitFor(() => expect(router.replace).toHaveBeenCalledTimes(1));
    expect(isIn(group)).toBe(true);
  });

  it('says that the invitation did not load, which is not the same as being over', async () => {
    server.use(http.get(INVITATION, () => HttpResponse.error(), { once: true }));
    open(theirs(TODAY));

    expect(await screen.findByText("Couldn't load this invitation")).toBeTruthy();
    fireEvent.press(screen.getByTestId('plans-retry'));
    expect(await screen.findByText(`Bruno invited you to read ${PLAN}`)).toBeTruthy();
  });
});

it('sends a person whose session is over to sign in', async () => {
  server.use(
    http.get(LIST, () => HttpResponse.json({ error: 'UNAUTHORIZED', message: '' }, { status: 401 }))
  );
  const group = theirs(TODAY);
  open(group);
  expect(await screen.findByText('You need a VerseMate account to join. It’s free.')).toBeTruthy();
  await joinIt();
  expect(router.push).toHaveBeenCalledWith({
    pathname: '/auth/login',
    params: { returnTo: `/join/${group.code}` },
  });
  expect(isIn(group)).toBe(false);
});

describe('a person without an account', () => {
  const comesBackSignedIn = async (view: ReturnType<typeof page>) => {
    signedIn(true);
    view.again();
    await settle();
  };

  const asksToJoin = async (group: { code: string }) => {
    signedIn(false);
    const view = open(group);
    expect(
      await screen.findByText('You need a VerseMate account to join. It’s free.')
    ).toBeTruthy();
    await joinIt();
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/auth/login',
      params: { returnTo: `/join/${group.code}` },
    });
    return view;
  };

  it('is in the plan as soon as they are signed in', async () => {
    const group = theirs(TODAY);
    const view = await asksToJoin(group);
    expect(isIn(group)).toBe(false);
    await comesBackSignedIn(view);

    expect(isIn(group)).toBe(true);
    expect(router.replace).toHaveBeenCalledTimes(1);
  });

  it('has not joined when they close the sign-in, also after signing in later', async () => {
    const group = theirs(TODAY);
    const view = await asksToJoin(group);
    act(() => {
      for (const focus of mockFocused) focus();
    });
    expect(screen.getByTestId('invitation-join')).toBeTruthy();
    await comesBackSignedIn(view);

    expect(isIn(group)).toBe(false);
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('decides again when their account already reads the plan', async () => {
    const { run } = openMockRun(MOCK_ACCOUNT, SLUG, '2026-12-01');
    const group = theirs(TODAY);
    const view = await asksToJoin(group);
    await comesBackSignedIn(view);

    expect(screen.getByText(`You’re already reading ${PLAN}.`)).toBeTruthy();
    expect(run.groupId).toBeNull();
    expect(mockGroupsServer.groups).toHaveLength(1);
  });
});
