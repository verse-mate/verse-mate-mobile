import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { router } from 'expo-router';
import { HttpResponse, http } from 'msw';
import type { ReactNode } from 'react';
import { type MeasureLayoutOnSuccessCallback, ScrollView, View } from 'react-native';
import PlanDayScreen from '@/app/plans/run/[subscriptionId]';
import { PlanProgressProvider } from '@/hooks/reading-plans/use-plan-progress';
import { analytics } from '@/lib/analytics/analytics';
import { AnalyticsEvent } from '@/lib/analytics/types';
import { mockRunId, resetMockReadingPlans } from '../../mocks/handlers/reading-plans.handlers';
import { server } from '../../mocks/server';

const BASE = 'http://localhost:4000/reading-plans';
const TODAY = '2026-12-08';
const SLUG = 'gospels-in-30-days';
const RUN = mockRunId(1);

let mockParams: Record<string, string | string[] | undefined> = {};

jest.mock('expo-router', () => ({
  useIsFocused: () => true,
  useFocusEffect: jest.fn(),
  router: {
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
    setParams: jest.fn(),
    dismissTo: jest.fn(),
    canGoBack: jest.fn(() => true),
  },
  useLocalSearchParams: () => mockParams,
}));

jest.mock('@/lib/analytics/analytics', () => ({
  analytics: { track: jest.fn() },
}));

jest.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'reader' }, isAuthenticated: true }),
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

const track = analytics.track as jest.Mock;
const eventsNamed = (name: AnalyticsEvent) => track.mock.calls.filter(([event]) => event === name);

async function startRun(startDate: string) {
  await fetch(`${BASE}/me`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ slug: SLUG, today: startDate }),
  });
}

async function tick(dayNumber: number, position = 1) {
  await fetch(`${BASE}/me/${RUN}/progress`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ day_number: dayNumber, position, completed: true, today: TODAY }),
  });
}

async function completeDays(...days: number[]) {
  for (const day of days) {
    if (day === 1) {
      await tick(1, 0);
      await tick(1, 1);
      await tick(1, 2);
    } else {
      await tick(day);
    }
  }
}

function countRequests(method: string, path: string) {
  const calls = { count: 0 };
  server.events.on('request:start', ({ request }) => {
    if (request.method === method && new URL(request.url).pathname.endsWith(path)) {
      calls.count += 1;
    }
  });
  return calls;
}

let client: QueryClient;

function renderScreen() {
  client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <PlanProgressProvider today={() => TODAY}>{children}</PlanProgressProvider>
    </QueryClientProvider>
  );
  return render(<PlanDayScreen />, { wrapper: Wrapper });
}

beforeEach(() => {
  jest.clearAllMocks();
  resetMockReadingPlans();
  server.events.removeAllListeners();
  mockParams = { subscriptionId: RUN };
});

describe('day screen status', () => {
  it('reads On track when every day before today is complete', async () => {
    await startRun('2026-12-06');
    await completeDays(1, 2);
    renderScreen();

    expect(await screen.findByText('Day 3 of 30 · Tuesday, Dec 8')).toBeTruthy();
    expect(within(screen.getByTestId('plan-status')).getByText('On track')).toBeTruthy();
  });

  it('shows no schedule chip to a reader who is behind', async () => {
    await startRun('2026-12-04');
    await completeDays(1, 2);
    renderScreen();

    expect(await screen.findByText('Day 5 of 30 · Tuesday, Dec 8')).toBeTruthy();
    expect(screen.queryByTestId('plan-status')).toBeNull();
  });

  it('counts days ahead even when today is not read', async () => {
    await startRun('2026-12-07');
    await completeDays(1, 3, 4);
    renderScreen();

    expect(
      await within(await screen.findByTestId('plan-status')).findByText('2 days ahead')
    ).toBeTruthy();
  });

  it('shows the day the strip selects, even a future one', async () => {
    await startRun('2026-12-08');
    mockParams = { subscriptionId: RUN, day: '7' };
    renderScreen();

    expect(await screen.findByText('Day 7 of 30 · Monday, Dec 14')).toBeTruthy();
    expect(screen.getByLabelText('Mark Luke 7 as read')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Day 9, Wednesday, December 16'));
    expect(router.setParams).toHaveBeenCalledWith({ day: '9' });
  });

  it('says the device date is wrong instead of offering Retry', async () => {
    server.use(
      http.get(`${BASE}/me/:id`, () =>
        HttpResponse.json({ error: 'DATE_OUT_OF_RANGE', message: 'bad date' }, { status: 400 })
      )
    );
    renderScreen();

    expect(await screen.findByText("Check your device's date")).toBeTruthy();
    expect(screen.queryByTestId('plans-retry')).toBeNull();
  });
});

describe('the strip of days', () => {
  const CELL = 80;
  const STEP = 90;
  const placeOf = (day: number) => 20 + (day - 1) * STEP;
  let scrollTo: jest.SpyInstance;

  beforeEach(() => {
    scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => {});
    jest.spyOn(ScrollView.prototype, 'getInnerViewRef').mockReturnValue({} as never);
    jest.spyOn(View.prototype, 'measureLayout').mockImplementation(function (
      this: { props: { testID?: string } },
      ...[, place]: unknown[]
    ) {
      const day = Number(this.props.testID?.replace('plan-strip-day-', ''));
      (place as MeasureLayoutOnSuccessCallback)(placeOf(day), 0, CELL, CELL);
    });
  });

  afterEach(() => {
    scrollTo.mockReset();
    jest.spyOn(ScrollView.prototype, 'getInnerViewRef').mockReset();
    jest.spyOn(View.prototype, 'measureLayout').mockReset();
  });

  it('opens at the selected day wherever its cell stands, and moves to the next one chosen', async () => {
    await startRun('2026-12-08');
    mockParams = { subscriptionId: RUN, day: '7' };
    const { rerender } = renderScreen();
    const strip = await screen.findByTestId('plan-day-strip');
    expect(scrollTo).not.toHaveBeenCalled();

    fireEvent(strip, 'contentSizeChange', 3000, 90);

    const [{ x, animated }] = scrollTo.mock.lastCall;
    expect(animated).toBe(false);
    expect(x).toBeGreaterThan(placeOf(4));
    expect(x).toBeLessThan(placeOf(7));

    mockParams = { subscriptionId: RUN, day: '20' };
    rerender(<PlanDayScreen />);
    expect(scrollTo).toHaveBeenLastCalledWith({ x: x + 13 * STEP, animated: true });
  });
});

describe('ticking on the day screen', () => {
  it('ticks a missed day late, recording the segment and the late day once', async () => {
    await startRun('2026-12-04');
    await completeDays(1, 2);
    mockParams = { subscriptionId: RUN, day: '3' };
    renderScreen();

    expect(await screen.findByLabelText('Day 3, Sunday, December 6, missed')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Mark Luke 3 as read'));

    await waitFor(() => expect(screen.getByLabelText('Mark Luke 3 as read')).toBeChecked());
    expect(await screen.findByLabelText('Day 3, Sunday, December 6, finished')).toBeTruthy();
    expect(eventsNamed(AnalyticsEvent.READING_PLAN_SEGMENT_COMPLETED)).toEqual([
      [
        AnalyticsEvent.READING_PLAN_SEGMENT_COMPLETED,
        { slug: SLUG, day: 3, position: 1, how: 'checkbox' },
      ],
    ]);
    expect(eventsNamed(AnalyticsEvent.READING_PLAN_DAY_COMPLETED)).toEqual([
      [AnalyticsEvent.READING_PLAN_DAY_COMPLETED, { slug: SLUG, day: 3, late: true, ahead: false }],
    ]);
  });

  it('unticks a read passage from the checklist, saving it as not read and recording no reading', async () => {
    await startRun('2026-12-08');
    await tick(1, 0);
    await tick(1, 1);
    const bodies: unknown[] = [];
    server.events.on('request:start', async ({ request }) => {
      if (request.method === 'PUT') bodies.push(await request.clone().json());
    });
    renderScreen();

    const check = await screen.findByLabelText('Mark Luke 1:5-25 as read');
    expect(check.props.accessibilityState.checked).toBe(true);
    fireEvent.press(check);

    await waitFor(() =>
      expect(
        screen.getByLabelText('Mark Luke 1:5-25 as read').props.accessibilityState.checked
      ).toBe(false)
    );
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toMatchObject({ day_number: 1, position: 1, completed: false });
    const run = await (await fetch(`${BASE}/me/${RUN}?today=${TODAY}`)).json();
    expect(run.days[0].ticked).toEqual([0]);
    expect(eventsNamed(AnalyticsEvent.READING_PLAN_SEGMENT_COMPLETED)).toHaveLength(0);
  });

  it('undoes a tick the server refuses and says so', async () => {
    await startRun('2026-12-08');
    server.use(
      http.put(`${BASE}/me/:id/progress`, () =>
        HttpResponse.json({ error: 'INTERNAL', message: 'boom' }, { status: 500 })
      )
    );
    renderScreen();

    fireEvent.press(await screen.findByLabelText('Mark John 1 as read'));

    expect(
      await screen.findByText("Couldn't save your check. It has been undone, so try again.")
    ).toBeTruthy();
    expect(screen.getByLabelText('Mark John 1 as read').props.accessibilityState.checked).toBe(
      false
    );
    expect(eventsNamed(AnalyticsEvent.READING_PLAN_SEGMENT_COMPLETED)).toHaveLength(0);
  });

  it('asks before the hand tick that would finish the plan', async () => {
    await startRun('2026-12-08');
    await completeDays(...Array.from({ length: 29 }, (_, i) => i + 1));
    mockParams = { subscriptionId: RUN, day: '30' };
    const puts = countRequests('PUT', '/progress');
    renderScreen();

    fireEvent.press(await screen.findByLabelText('Mark Luke 30 as read'));
    fireEvent.press(await screen.findByText('Not yet'));
    expect(puts.count).toBe(0);

    fireEvent.press(screen.getByLabelText('Mark Luke 30 as read'));
    fireEvent.press(await screen.findByText('Finish plan'));
    await waitFor(() => expect(puts.count).toBe(1));
    expect(await screen.findByText('Plan complete')).toBeTruthy();
    expect(screen.getByText('Plan Completed, Bronze')).toBeTruthy();
    expect(screen.getByText('You have finished 1 plan. 2 more reach Silver.')).toBeTruthy();
    expect(eventsNamed(AnalyticsEvent.READING_PLAN_COMPLETED)).toEqual([
      [AnalyticsEvent.READING_PLAN_COMPLETED, { slug: SLUG }],
    ]);

    fireEvent.press(screen.getByTestId('plan-complete-see-completed'));
    expect(router.dismissTo).toHaveBeenCalledWith({
      pathname: '/plans',
      params: { tab: 'completed' },
    });
  });
});

describe('moments after reading', () => {
  it('shows the Plan Started badge after a first start, then the day', async () => {
    await startRun('2026-12-08');
    mockParams = { subscriptionId: RUN, earned: 'plan_started:1' };
    renderScreen();

    // It says what this is, which badge, the level and why, and how far the next level is
    expect(await screen.findByText('New badge')).toBeTruthy();
    expect(screen.getByText('Plan Started')).toBeTruthy();
    expect(screen.getByText('Bronze badge')).toBeTruthy();
    expect(
      screen.getByText('You started your first reading plan. Start 2 more to reach Silver.')
    ).toBeTruthy();
    fireEvent.press(screen.getByTestId('plan-badge-continue'));
    expect(router.setParams).toHaveBeenCalledWith({ earned: undefined });
  });

  it('opens the day of a link that names its badges twice', async () => {
    await startRun('2026-12-08');
    mockParams = { subscriptionId: RUN, earned: ['plan_started:1', 'plan_started:1'] };
    renderScreen();

    expect(await screen.findByTestId('plan-day-strip')).toBeTruthy();
  });

  it('says a day read to the end is complete and continues to the next open day', async () => {
    await startRun('2026-12-08');
    await completeDays(1, 3, 4);
    await tick(2);
    mockParams = { subscriptionId: RUN, day: '2', done: 'day' };
    renderScreen();

    expect(await screen.findByText('Day 2 complete')).toBeTruthy();
    expect(screen.getByText('4 of 30 days read.')).toBeTruthy();
    fireEvent.press(screen.getByText('Continue to Day 5'));
    expect(router.setParams).toHaveBeenCalledWith({
      day: '5',
      done: undefined,
      earned: undefined,
    });
  });

  it('sends the reader back to a missed day once no later day is open', async () => {
    await startRun('2026-12-08');
    await completeDays(...Array.from({ length: 29 }, (_, i) => i + 2));
    mockParams = { subscriptionId: RUN, day: '30', done: 'day' };
    renderScreen();

    expect(await screen.findByText('You still have Day 1 to read. Pick it up next.')).toBeTruthy();
    expect(screen.getByText('Continue to Day 1')).toBeTruthy();
  });
});

describe('reading from the day screen', () => {
  it('continues at the first unread passage with the plan in the reader route', async () => {
    await startRun('2026-12-08');
    await tick(1, 0);
    renderScreen();

    fireEvent.press(await screen.findByText('Continue with Luke 1:5-25'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/bible/[bookId]/[chapterNumber]',
      params: {
        bookId: '42',
        chapterNumber: '1',
        plan: RUN,
        day: '1',
        seg: '1',
        verse: '5',
        endVerse: '25',
      },
    });
  });

  it('reads a complete day again without changing any tick', async () => {
    await startRun('2026-12-08');
    await completeDays(1);
    mockParams = { subscriptionId: RUN, day: '1' };
    const puts = countRequests('PUT', '/progress');
    renderScreen();

    fireEvent.press(await screen.findByText('Read Again'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/plans/devotional',
      params: { plan: RUN, day: '1', seg: '0' },
    });
    expect(puts.count).toBe(0);
  });
});

describe('Catch Me Up', () => {
  it('is not in the menu when no day is missed', async () => {
    await startRun('2026-12-08');
    renderScreen();

    fireEvent.press(await screen.findByLabelText('More options'));
    expect(screen.getByText('Plan settings')).toBeTruthy();
    expect(screen.queryByText('Catch Me Up')).toBeNull();
  });

  it('names the new end date and the old one, then shifts the dates once', async () => {
    await startRun('2026-12-03');
    await completeDays(1, 2);
    renderScreen();

    fireEvent.press(await screen.findByLabelText('More options'));
    fireEvent.press(screen.getByText('Catch Me Up'));
    expect(
      screen.getByText(
        "Your plan's dates move so the first day you haven't finished is today. Days you've read keep their checks. It will end January 4 instead of January 1."
      )
    ).toBeTruthy();
    fireEvent.press(screen.getByText('Shift dates'));

    expect(
      await within(await screen.findByTestId('plan-status')).findByText('On track')
    ).toBeTruthy();
    expect(screen.getByText('Day 3 of 30 · Tuesday, Dec 8')).toBeTruthy();
    expect(eventsNamed(AnalyticsEvent.READING_PLAN_CAUGHT_UP)).toEqual([
      [AnalyticsEvent.READING_PLAN_CAUGHT_UP, { slug: SLUG, missed_days: 3 }],
    ]);
  });

  it('keeps a day completed after a gap ticked, so the plan reads a day ahead', async () => {
    await startRun('2026-12-02');
    await completeDays(1, 2, 5);
    renderScreen();

    fireEvent.press(await screen.findByLabelText('More options'));
    fireEvent.press(screen.getByText('Catch Me Up'));
    fireEvent.press(screen.getByText('Shift dates'));

    expect(
      await within(await screen.findByTestId('plan-status')).findByText('1 day ahead')
    ).toBeTruthy();
  });

  it('says a failed Catch Me Up changed nothing', async () => {
    await startRun('2026-12-03');
    await completeDays(1, 2);
    server.use(
      http.post(`${BASE}/me/:id/catch-up`, () =>
        HttpResponse.json({ error: 'INTERNAL', message: 'boom' }, { status: 500 })
      )
    );
    renderScreen();

    fireEvent.press(await screen.findByLabelText('More options'));
    fireEvent.press(screen.getByText('Catch Me Up'));
    fireEvent.press(screen.getByText('Shift dates'));

    expect(
      await screen.findByText("Couldn't catch up. Your plan's dates haven't changed, so try again.")
    ).toBeTruthy();
    expect(screen.getByText('Day 6 of 30 · Tuesday, Dec 8')).toBeTruthy();
    expect(eventsNamed(AnalyticsEvent.READING_PLAN_CAUGHT_UP)).toHaveLength(0);
  });
});

describe('a run that is no longer followed', () => {
  async function stopRun() {
    await startRun('2026-12-06');
    await fetch(`${BASE}/me/${RUN}?today=${TODAY}`, { method: 'DELETE' });
  }

  it.each([
    ['stopped on another phone', RUN, stopRun],
    ['not on this account', mockRunId(99), async () => {}],
  ])('opens My Plans with the notice for a run %s, with no Retry', async (_why, id, arrange) => {
    await arrange();
    mockParams = { subscriptionId: id };
    renderScreen();

    await waitFor(() =>
      expect(router.dismissTo).toHaveBeenCalledWith('/plans?notice=no-longer-followed')
    );
    expect(screen.queryByTestId('plans-retry')).toBeNull();
  });
});

describe('a failed refresh', () => {
  it('keeps the day on screen when a background refresh fails', async () => {
    await startRun('2026-12-06');
    await completeDays(1, 2);
    renderScreen();
    expect(await screen.findByText('Day 3 of 30 · Tuesday, Dec 8')).toBeTruthy();

    server.use(
      http.get(`${BASE}/me/:subscriptionId`, () =>
        HttpResponse.json(
          { error: 'INTERNAL_SERVER_ERROR', message: 'An unexpected error occurred' },
          { status: 500 }
        )
      )
    );
    await act(async () => {
      await client.refetchQueries();
      await new Promise((resolve) => setTimeout(resolve, 100));
    });

    expect(screen.getByText('Day 3 of 30 · Tuesday, Dec 8')).toBeTruthy();
    expect(screen.queryByTestId('plans-retry')).toBeNull();
  });
});
