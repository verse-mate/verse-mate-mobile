import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { HttpResponse, http } from 'msw';
import { type ReactNode, useSyncExternalStore } from 'react';
import { AppState, Share } from 'react-native';
import PlanPage from '@/app/plans/[slug]';
import PlansHome from '@/app/plans/index';
import PlanDayScreen from '@/app/plans/run/[subscriptionId]';
import PlanSettingsScreen from '@/app/plans/run/[subscriptionId]/settings';
import { ToastProvider } from '@/contexts/ToastContext';
import { PlanProgressProvider } from '@/hooks/reading-plans/use-plan-progress';
import { initI18n } from '@/lib/i18n';
import { takeFocus } from '@/utils/take-focus';
import { featuresHandler } from '../../mocks/handlers/features.handlers';
import {
  mockFriend,
  mockGroupsServer,
  openMockGroup,
  resetMockPlanGroups,
  shareMockRun,
} from '../../mocks/handlers/plan-groups.handlers';
import {
  addDays,
  MOCK_ACCOUNT,
  mockGospelsPlan,
  mockStoppedWithoutComments,
  openMockRun,
  resetMockReadingPlans,
  type StoredRun,
} from '../../mocks/handlers/reading-plans.handlers';
import { server } from '../../mocks/server';

type Params = Record<string, string | undefined>;
type Place = { path: string; params: Params };
type Href = string | { pathname: string; params?: Params };

const mockTrip = {
  places: [] as Place[],
  listeners: new Set<() => void>(),
  here: () => mockTrip.places[mockTrip.places.length - 1],
  go(places: Place[]) {
    mockTrip.places = places;
    for (const listener of mockTrip.listeners) listener();
  },
};
const mockListen = (listener: () => void) => {
  mockTrip.listeners.add(listener);
  return () => void mockTrip.listeners.delete(listener);
};
const mockPlaceOf = (href: Href): Place => {
  if (typeof href !== 'string') return { path: href.pathname, params: href.params ?? {} };
  const run = href.match(/^\/plans\/run\/([^/]+)$/)?.[1];
  return run
    ? { path: '/plans/run/[subscriptionId]', params: { subscriptionId: run } }
    : { path: href, params: {} };
};

jest.mock('expo-router', () => {
  const { useEffect, useSyncExternalStore: useStore } =
    jest.requireActual<typeof import('react')>('react');
  return {
    useFocusEffect: (effect: () => undefined | (() => void)) => useEffect(effect, [effect]),
    useLocalSearchParams: () => useStore(mockListen, () => mockTrip.here().params),
    router: {
      push: (href: Href) => mockTrip.go([...mockTrip.places, mockPlaceOf(href)]),
      replace: (href: Href) => mockTrip.go([...mockTrip.places.slice(0, -1), mockPlaceOf(href)]),
      dismissTo: (href: Href) => mockTrip.go([mockPlaceOf(href)]),
      back: () => mockTrip.go(mockTrip.places.slice(0, -1)),
      canGoBack: () => mockTrip.places.length > 1,
      setParams: (params: Params) =>
        mockTrip.go([
          ...mockTrip.places.slice(0, -1),
          { ...mockTrip.here(), params: { ...mockTrip.here().params, ...params } },
        ]),
    },
  };
});

jest.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user-1' }, isAuthenticated: true }),
}));
jest.mock('@/utils/take-focus', () => ({ takeFocus: jest.fn() }));
jest.unmock('@/contexts/ToastContext');
jest.mock('@/components/bible/HamburgerMenu', () => ({ HamburgerMenu: () => null }));
jest.mock('@/lib/analytics/analytics', () => ({ analytics: { track: jest.fn() } }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

const SCREENS: Record<string, () => ReactNode> = {
  '/plans': PlansHome,
  '/plans/[slug]': PlanPage,
  '/plans/run/[subscriptionId]': PlanDayScreen,
  '/plans/run/[subscriptionId]/settings': PlanSettingsScreen,
};

function App() {
  const { path } = useSyncExternalStore(mockListen, mockTrip.here);
  const Screen = SCREENS[path];
  return <Screen />;
}

const TODAY = '2026-12-08';
const SLUG = 'gospels-in-30-days';
const PLAN = 'The Gospels in 30 Days';
const LAST_DAY = 30;
const GROUPS = 'http://localhost:4000/plan-groups';

const share = jest.spyOn(Share, 'share');

function open(href: Href) {
  mockTrip.go([{ path: '/plans', params: {} }, mockPlaceOf(href)]);
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity },
      mutations: { retry: false, gcTime: Infinity },
    },
  });
  render(
    <QueryClientProvider client={client}>
      <PlanProgressProvider today={() => TODAY}>
        <ToastProvider>
          <App />
        </ToastProvider>
      </PlanProgressProvider>
    </QueryClientProvider>
  );
}

const openPage = () => open({ pathname: '/plans/[slug]', params: { slug: SLUG } });
const openDay = (run: StoredRun, params: Params = {}) =>
  open({
    pathname: '/plans/run/[subscriptionId]',
    params: { subscriptionId: run.subscriptionId, ...params },
  });
const openSettings = (run: StoredRun, params: Params = {}) => {
  openDay(run);
  act(() =>
    mockTrip.go([
      ...mockTrip.places,
      {
        path: '/plans/run/[subscriptionId]/settings',
        params: { subscriptionId: run.subscriptionId, ...params },
      },
    ])
  );
};

const press = async (testID: string) => fireEvent.press(await screen.findByTestId(testID));
const allow = (features: Record<string, boolean>) => server.use(featuresHandler(features));
const everyone = () => allow({ 'reading-plans': true, 'plan-groups': true });

function read(run: StoredRun, ...days: number[]) {
  for (const day of days) {
    const { segments } = mockGospelsPlan.days[day - 1];
    run.ticked.set(day, new Set(segments.map(({ position }) => Number(position))));
  }
}

const friendsWhoRead = (days: Record<string, number[]>) =>
  Object.entries(days).map(([name, finished_days]) => mockFriend(name, { finished_days }));

const shared = (startDate: string, days: Record<string, number[]> = {}, hostId?: string) =>
  shareMockRun(MOCK_ACCOUNT, SLUG, startDate, friendsWhoRead(days), hostId);

beforeAll(async () => {
  await initI18n();
});

beforeEach(() => {
  resetMockReadingPlans();
  resetMockPlanGroups();
  share.mockReset().mockResolvedValue({ action: Share.sharedAction, activityType: undefined });
  everyone();
});

describe('starting a plan with friends', () => {
  it('starts it tomorrow unless another day is picked, and hands over the invitation', async () => {
    openPage();
    await press('plan-start-with-friends');
    expect(screen.getByTestId('first-day-1')).toBeChecked();
    expect(screen.getByLabelText('Tomorrow, Wednesday, December 9')).toBeTruthy();
    await press('first-day-start');

    expect(await screen.findByText('Nobody has joined yet.')).toBeTruthy();
    expect(screen.getByText('Starts tomorrow')).toBeTruthy();
    expect(share).toHaveBeenCalledTimes(1);
    expect(share.mock.calls[0][0]).toEqual({
      message: expect.stringMatching(/December 9(.|\n)*\/join\/CODE2221$/),
    });
    expect(mockTrip.here().params.invite).toBeUndefined();
  });

  it('offers today to two weeks ahead, and starts on the day picked', async () => {
    openPage();
    await press('plan-start-with-friends');
    expect(screen.getAllByRole('radio')).toHaveLength(15);
    expect(screen.getByLabelText('Tuesday, December 22')).toBeTruthy();
    await press('first-day-3');
    await press('first-day-start');

    expect(await screen.findByText('Starts December 11')).toBeTruthy();
    expect(mockGroupsServer.groups[0].startDate).toBe('2026-12-11');
  });

  it('keeps the plan and the people when the share sheet is closed, with the way to invite again', async () => {
    share.mockResolvedValue({ action: Share.dismissedAction, activityType: undefined });
    openPage();
    await press('plan-start-with-friends');
    await press('first-day-start');
    await press('plan-invite-again');
    await waitFor(() => expect(share).toHaveBeenCalledTimes(2));
    expect(share.mock.calls[1]).toEqual(share.mock.calls[0]);
  });

  it('is not offered with the feature off, and Start Plan stays', async () => {
    allow({ 'reading-plans': true, 'plan-groups': false });
    openPage();
    expect(await screen.findByTestId('plan-start')).toBeTruthy();
    await act(async () => {});
    expect(screen.queryByTestId('plan-start-with-friends')).toBeNull();
  });

  it.each([
    ['fails', 500, 'INTERNAL', "Couldn't start the plan. Nothing was changed, so try again."],
    ['has a wrong device date', 400, 'DATE_OUT_OF_RANGE', /device's date/],
  ])('starts nothing when it %s, and says so', async (_what, status, error, words) => {
    server.use(http.post(GROUPS, () => HttpResponse.json({ error, message: '' }, { status })));
    openPage();
    await press('plan-start-with-friends');
    await press('first-day-start');
    expect(await screen.findByText(words)).toBeTruthy();
    expect(screen.getByTestId('plan-start-with-friends')).toBeEnabled();
    expect(share).not.toHaveBeenCalled();
  });
});

describe('inviting to a plan already running', () => {
  it('opens a plan read alone to friends from its menu, with its own dates', async () => {
    const { run } = openMockRun(MOCK_ACCOUNT, SLUG, '2026-12-06');
    read(run, 1, 2);
    openDay(run);
    await press('plan-day-menu');
    await press('plan-menu-invite');

    expect(await screen.findByText('Nobody has joined yet.')).toBeTruthy();
    expect(share).toHaveBeenCalledTimes(1);
    expect(share.mock.calls[0][0]).toEqual({ message: expect.stringMatching(/December 6/) });
  });

  it('keeps the menu under the share sheet, which iOS does not open over one that is leaving', async () => {
    const { run } = shared(TODAY, { Bruno: [] });
    openDay(run);
    await screen.findByTestId('plan-people');
    let close = () => {};
    share.mockImplementation(
      () =>
        new Promise((resolve) => {
          close = () => resolve({ action: Share.dismissedAction, activityType: undefined });
        })
    );
    await press('plan-day-menu');
    await press('plan-menu-invite');
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId('plan-menu-invite')).toBeTruthy();
    await press('plan-menu-invite');
    expect(share).toHaveBeenCalledTimes(1);

    await act(async () => close());
    expect(screen.queryByTestId('plan-menu-invite')).toBeNull();
  });

  it('is not in the menu with the feature off, for a plan read alone', async () => {
    allow({ 'reading-plans': true, 'plan-groups': false });
    openDay(openMockRun(MOCK_ACCOUNT, SLUG, TODAY).run);
    await press('plan-day-menu');
    await act(async () => {});
    expect(screen.queryByTestId('plan-menu-invite')).toBeNull();
  });

  it.each([
    ['who is not the host', TODAY, { Bruno: [] }, 'friend-bruno'],
    ['with five people in it', TODAY, { Bruno: [], Clara: [], Davi: [], Eva: [] }, undefined],
    ['after its last day', addDays(TODAY, -LAST_DAY), { Bruno: [] }, undefined],
  ])('is not in the menu of a person %s', async (_who, start, friends, host) => {
    const { run } = shared(start, friends as Record<string, number[]>, host);
    openDay(run);
    await screen.findByTestId('plan-people');
    await press('plan-day-menu');
    expect(screen.getByTestId('plan-menu-settings')).toBeTruthy();
    expect(screen.queryByTestId('plan-menu-invite')).toBeNull();
  });
});

describe('the day of a shared plan', () => {
  it('shows who has read it, and follows the reader’s own ticks at once', async () => {
    const { run } = shared('2026-12-06', { Bruno: [1, 2, 3], Clara: [1] });
    openDay(run);
    const people = await screen.findByTestId('plan-people');
    expect(people).toHaveAccessibleName(
      'People in this plan. Ana has not read this day yet. Bruno has read this day. Clara has not read this day yet.'
    );
    fireEvent.press(screen.getByLabelText(/^Mark .* as read$/));
    expect(await screen.findByLabelText(/Ana has read this day\./)).toBeTruthy();
  });

  it('shows of another person only the name, the picture and how many days they finished', async () => {
    const { run } = shared('2026-12-06', { Bruno: [1, 2, 3] });
    openDay(run);
    await press('plan-people');
    await press('plan-person-friend-bruno');
    expect(screen.getByText('Bruno Lima')).toBeTruthy();
    expect(screen.getByText('3 days finished')).toBeTruthy();
    expect(screen.getByTestId('person-remove')).toBeTruthy();
  });

  it('shows who joined meanwhile when the reader comes back to it', async () => {
    const { run, group } = shared('2026-12-06');
    const listening = jest.spyOn(AppState, 'addEventListener');
    openDay(run);
    await screen.findByText('Nobody has joined yet.');
    group.people.push(mockFriend('Bruno'));
    act(() => {
      for (const [, changed] of listening.mock.calls) changed('active');
    });
    expect(await screen.findByTestId('plan-people')).toBeTruthy();
  });

  it('has no people when the plan is read alone', async () => {
    openDay(openMockRun(MOCK_ACCOUNT, SLUG, TODAY).run);
    expect(await screen.findByTestId('plan-status')).toBeTruthy();
    expect(screen.queryByTestId('plan-people')).toBeNull();
    expect(screen.queryByTestId('plan-people-loading')).toBeNull();
  });

  it('is readable when the people cannot be loaded, with a way to try again', async () => {
    const { run, group } = shared('2026-12-06', { Bruno: [] });
    server.use(
      http.get(`${GROUPS}/${group.id}`, () => HttpResponse.json({}, { status: 500 }), {
        once: true,
      })
    );
    openDay(run);
    await press('plan-people-retry');
    expect(await screen.findByTestId('plan-people')).toBeTruthy();
    expect(screen.getByTestId('plan-day-read')).toBeTruthy();
  });

  it('opens on day 1 before the first date and says when it starts, also once that day is read', async () => {
    const { run } = shared('2026-12-10', { Bruno: [] });
    read(run, 1);
    openDay(run);
    expect(await screen.findByText('Starts December 10')).toBeTruthy();
    expect(screen.getByText('Day 1 of 30 · Thursday, Dec 10')).toBeTruthy();
    expect(screen.queryByTestId('plan-status')).toBeNull();
  });

  it('counts no day before the reader joined as missed, also in the strip', async () => {
    const { run } = shared('2026-12-03', { Bruno: [1, 2] }, 'friend-bruno');
    run.countsFrom = 4;
    read(run, 5);
    openDay(run);
    expect(await screen.findByText('1 missed day')).toBeTruthy();
    expect(screen.getByLabelText('Day 3, Saturday, December 5')).toBeTruthy();
    expect(screen.getByLabelText('Day 4, Sunday, December 6, missed')).toBeTruthy();
  });

  it('never offers Catch Me Up while the dates belong to others too', async () => {
    const { run } = shared('2026-12-06', { Bruno: [] });
    openDay(run);
    await screen.findByTestId('plan-people');
    expect(screen.getByText('Read them when you can.')).toBeTruthy();
    await press('plan-day-menu');
    expect(screen.queryByTestId('plan-menu-catch-up')).toBeNull();
    await press('plans-sheet-close');
    fireEvent.press(await screen.findByText('2 missed days'));
    expect(await screen.findByText(/a shared plan’s days don’t move/)).toBeTruthy();
    expect(screen.queryByTestId('plan-missed-catch-up')).toBeNull();
  });

  it('keeps Catch Me Up for a host nobody has joined', async () => {
    openDay(shared('2026-12-06').run);
    await screen.findByText('Nobody has joined yet.');
    await press('plan-day-menu');
    expect(await screen.findByTestId('plan-menu-catch-up')).toBeTruthy();
  });
});

describe('a plan that has not begun', () => {
  it('is listed with its first date, and with its progress only once a day is read', async () => {
    const { run } = shared('2026-12-10');
    open('/plans');
    const row = await screen.findByTestId(`plans-active-${SLUG}`);
    expect(row).toHaveAccessibleName(`${PLAN}, Starts December 10`);
    expect(within(row).queryByRole('progressbar')).toBeNull();
    screen.unmount();

    read(run, 1);
    open('/plans');
    const again = await screen.findByTestId(`plans-active-${SLUG}`);
    expect(within(again).getByText('Starts December 10')).toBeTruthy();
    expect(within(again).getByRole('progressbar')).toBeTruthy();
  });

  it('says on its page when it starts, and opens day 1', async () => {
    shared('2026-12-10');
    openPage();
    expect(await screen.findByText('Starts December 10')).toBeTruthy();
    expect(screen.queryByText(/Day 1 of 30/)).toBeNull();
    expect(screen.queryByTestId('plan-start-with-friends')).toBeNull();
    fireEvent.press(screen.getByText('Open Day 1'));
    expect(await screen.findByText('Day 1 of 30 · Thursday, Dec 10')).toBeTruthy();
  });

  it('shows in its settings the dates and when it starts, with no day and no status', async () => {
    openSettings(shared('2026-12-10').run);
    expect(await screen.findByText('Starts Thursday, December 10')).toBeTruthy();
    expect(screen.getByText('Thu, Dec 10, 2026')).toBeTruthy();
    expect(screen.queryByText(/Day \d+ of 30/)).toBeNull();
    expect(screen.queryByTestId('plan-status')).toBeNull();
  });
});

describe('the settings of a shared plan', () => {
  it('give the host the invitation and the way to remove a person', async () => {
    openSettings(shared('2026-12-06', { Bruno: [1] }).run);
    expect(await screen.findByLabelText('Invite Friends. Room for 3 more')).toBeTruthy();
    expect(screen.getByLabelText('Ana Souza. You. Host. 0 days finished')).toBeTruthy();
    await press('plan-person-friend-bruno');
    expect(await screen.findByTestId('person-remove')).toBeTruthy();
  });

  it('give the others neither', async () => {
    openSettings(shared('2026-12-06', { Bruno: [1] }, 'friend-bruno').run);
    await press('plan-person-friend-bruno');
    expect(await screen.findByTestId('person-report')).toBeTruthy();
    expect(screen.queryByTestId('person-remove')).toBeNull();
    expect(screen.queryByText('Invitation')).toBeNull();
  });

  it('say that a plan with five people is full', async () => {
    openSettings(shared('2026-12-06', { Bruno: [], Clara: [], Davi: [], Eva: [] }).run);
    expect(await screen.findByText('This plan is full.')).toBeTruthy();
    expect(screen.queryByTestId('invitation-send')).toBeNull();
  });

  it('replace the link after asking, and send the new one from then on', async () => {
    const { run, group } = shared('2026-12-06');
    const before = group.code;
    openSettings(run);
    await press('invitation-replace');
    await press('invitation-replace-confirm');
    expect(await screen.findByText('The link was replaced')).toBeTruthy();
    await press('invitation-send');
    await waitFor(() => expect(share).toHaveBeenCalled());
    expect(share.mock.calls[0][0]).toEqual({
      message: expect.stringMatching(new RegExp(`/join/${group.code}$`)),
    });
    expect(group.code).not.toBe(before);
  });

  it('remove a person after asking, and move the focus to the next one', async () => {
    const { run } = shared('2026-12-06', { Bruno: [], Clara: [] });
    openSettings(run);
    await press('plan-person-friend-bruno');
    await press('person-remove');
    expect(await screen.findByText('Remove Bruno?')).toBeTruthy();
    jest.mocked(takeFocus).mockClear();
    fireEvent.press(screen.getByRole('button', { name: 'Remove Bruno' }));
    expect(await screen.findByText('Bruno is no longer in this plan')).toBeTruthy();
    expect(mockGroupsServer.removedByYou).toEqual(['friend-bruno']);
    expect(screen.queryByTestId('plan-person-friend-bruno')).toBeNull();
    expect(screen.getByTestId('plan-person-friend-clara')).toBeTruthy();
    expect(takeFocus).toHaveBeenCalledTimes(1);
  });
});

describe('leaving a shared plan', () => {
  it('keeps the plan with what was read, and brings Catch Me Up back', async () => {
    const { run } = shared('2026-12-04', { Bruno: [] });
    read(run, 1, 2);
    openSettings(run);
    await press('plan-leave');
    expect(screen.getByText(/go on alone\. Bruno becomes the host\.$/)).toBeTruthy();
    await press('comments-choice-confirm');

    expect(await screen.findByText('You left the shared plan')).toBeTruthy();
    expect(mockTrip.here().path).toBe('/plans/run/[subscriptionId]');
    expect(screen.queryByTestId('plan-people')).toBeNull();
    expect(screen.getByText('2 missed days')).toBeTruthy();
    expect(mockGroupsServer.deletedCommentsIn).toEqual([]);
    await press('plan-day-menu');
    expect(screen.getByTestId('plan-menu-catch-up')).toBeTruthy();
  });

  it('takes the comments along when asked to', async () => {
    const { run, group } = shared('2026-12-06', { Bruno: [] });
    openSettings(run);
    await press('plan-leave');
    await press('delete-comments');
    expect(screen.getByTestId('comments-choice-confirm')).toHaveTextContent('Delete and Leave');
    await press('comments-choice-confirm');
    await waitFor(() => expect(mockGroupsServer.deletedCommentsIn).toEqual([group.id]));
  });

  it('changes nothing when it fails, and says so', async () => {
    const { run, group } = shared('2026-12-06', { Bruno: [] });
    server.use(http.post(`${GROUPS}/${group.id}/leave`, () => HttpResponse.error()));
    openSettings(run);
    await press('plan-leave');
    await press('comments-choice-confirm');
    expect(
      await screen.findByText('Couldn’t leave. You’re still in the shared plan, so try again.')
    ).toBeTruthy();
    expect(screen.getByTestId('plan-person-friend-bruno')).toBeTruthy();
  });

  it('happens too when the plan is stopped, with the same choice about the comments', async () => {
    const { run } = shared('2026-12-06', { Bruno: [] });
    openSettings(run, { stop: '1' });
    expect(await screen.findByText(/and you leave the shared plan/)).toBeTruthy();
    await press('delete-comments');
    await press('comments-choice-confirm');
    await waitFor(() => expect(mockTrip.here().path).toBe('/plans'));
    expect(mockStoppedWithoutComments).toEqual([run.subscriptionId]);
  });

  it('is told once to a person the host removed, with the same choice', async () => {
    const { run } = openMockRun(MOCK_ACCOUNT, SLUG, '2026-12-06');
    run.removedFrom = openMockGroup(SLUG, '2026-12-06', [mockFriend('Bruno')]).id;
    const removedFrom = run.removedFrom;
    openDay(run);
    expect(await screen.findByText(`Reading ${PLAN} on your own`)).toBeTruthy();
    await press('delete-comments');
    await press('comments-choice-confirm');
    await waitFor(() => expect(mockGroupsServer.deletedCommentsIn).toEqual([removedFrom]));
    expect(run.removedFrom).toBeNull();
    expect(screen.queryByText(`Reading ${PLAN} on your own`)).toBeNull();
  });
});

describe('after blocking a person of the plan', () => {
  beforeEach(() => {
    server.use(
      http.put('http://localhost:4000/people/:id/block', () => HttpResponse.json({ success: true }))
    );
  });

  async function blockBruno(run: StoredRun) {
    openDay(run);
    await press('plan-people');
    await press('plan-person-friend-bruno');
    await press('person-block');
    await press('block-confirm');
    await screen.findByText('Bruno is blocked');
  }

  it('offers a member to leave', async () => {
    const { run } = shared('2026-12-06', { Bruno: [] }, 'friend-bruno');
    await blockBruno(run);
    await press('blocked-end');
    await press('comments-choice-confirm');
    expect(await screen.findByText('You left the shared plan')).toBeTruthy();
    expect(run.groupId).toBeNull();
  });

  it('offers the host to remove the person', async () => {
    const { run } = shared('2026-12-06', { Bruno: [] });
    await blockBruno(run);
    await press('blocked-end');
    expect(await screen.findByText('Bruno is no longer in this plan')).toBeTruthy();
    expect(mockGroupsServer.removedByYou).toEqual(['friend-bruno']);
  });

  it('changes nobody’s place when they stay', async () => {
    const { run } = shared('2026-12-06', { Bruno: [], Clara: [] }, 'friend-bruno');
    await blockBruno(run);
    await press('blocked-stay');
    expect(await screen.findByLabelText(/Ana .* Bruno .* Clara /)).toBeTruthy();
  });
});

describe('a finished shared plan', () => {
  const every = Array.from({ length: LAST_DAY }, (_, i) => i + 1);

  const finished = () => {
    const { run, group } = shared('2026-11-09', { Bruno: every, Clara: [1, 2] });
    read(run, ...every);
    run.status = 'completed';
    run.completedSeq = 1;
    return { run, group };
  };

  it('says who else has finished, and offers another plan with friends', async () => {
    const { run } = finished();
    openDay(run, { day: '30', done: 'plan' });
    expect(await screen.findByText('Bruno has finished too')).toBeTruthy();
    await press('plan-complete-read-another');
    expect(mockTrip.here()).toEqual({ path: '/plans', params: { tab: 'find' } });
  });

  it('opens from Completed with its people, its days and the way to leave', async () => {
    const { run } = finished();
    open({ pathname: '/plans/[slug]', params: { slug: SLUG, run: run.subscriptionId } });
    expect(await screen.findByLabelText('You, Bruno and Clara. See them')).toBeTruthy();
    expect(screen.getByTestId('plan-start')).toHaveTextContent('Start Plan Again');

    await press('plan-day-7');
    expect(await screen.findByText(/^Day 7 of 30/)).toBeTruthy();
    expect(await screen.findByTestId('plan-people')).toBeTruthy();
    expect(screen.queryByTestId('plan-day-menu')).toBeNull();
    act(() => mockTrip.go(mockTrip.places.slice(0, -1)));

    await press('plan-page-settings');
    expect(await screen.findByTestId('plan-leave')).toBeTruthy();
    expect(screen.queryByTestId('plan-stop')).toBeNull();
    expect(screen.queryByTestId('invitation-send')).toBeNull();
  });
});
