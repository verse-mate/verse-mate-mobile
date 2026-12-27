import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { HttpResponse, http } from 'msw';
import type { ReactNode } from 'react';
import PlanPage from '@/app/plans/[slug]';
import { useAuth } from '@/contexts/AuthContext';
import { PlanProgressProvider } from '@/hooks/reading-plans/use-plan-progress';
import { analytics } from '@/lib/analytics/analytics';
import { AnalyticsEvent } from '@/lib/analytics/types';
import { dropHeld, holdPlanStart, takePlanStart } from '@/lib/reading-plans/pending-start';
import { mockRunId, resetMockReadingPlans } from '../../mocks/handlers/reading-plans.handlers';
import { server } from '../../mocks/server';

const BASE = 'http://localhost:4000/reading-plans';
const TODAY = '2026-12-08';
const SLUG = 'gospels-in-30-days';

let mockParams: Record<string, string | undefined> = {};
const mockFocused = new Set<() => void>();

jest.mock('expo-router', () => ({
  useIsFocused: () => true,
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
    setParams: jest.fn(),
    canGoBack: jest.fn(() => true),
  },
  useLocalSearchParams: () => mockParams,
}));

jest.mock('@/contexts/AuthContext', () => ({ useAuth: jest.fn() }));

jest.mock('@/lib/analytics/analytics', () => ({
  analytics: { track: jest.fn() },
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

const mockUseAuth = useAuth as jest.Mock;
const track = analytics.track as jest.Mock;

function signedIn(value: boolean) {
  mockUseAuth.mockReturnValue({ isAuthenticated: value });
}

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <PlanProgressProvider today={() => TODAY}>{children}</PlanProgressProvider>
    </QueryClientProvider>
  );
  return render(<PlanPage />, { wrapper: Wrapper });
}

function countStarts() {
  const calls = { count: 0 };
  server.events.on('request:start', ({ request }) => {
    if (request.method === 'POST' && new URL(request.url).pathname === '/reading-plans/me') {
      calls.count += 1;
    }
  });
  return calls;
}

const eventsNamed = (name: AnalyticsEvent) => track.mock.calls.filter(([event]) => event === name);

beforeEach(() => {
  jest.clearAllMocks();
  dropHeld();
  resetMockReadingPlans();
  server.events.removeAllListeners();
  mockParams = { slug: SLUG, source: 'search' };
});

describe('plan page', () => {
  it('records the view once with the plan and where it was opened from', async () => {
    signedIn(true);
    const view = renderPage();
    await screen.findByText('Plan by VerseMate');
    view.rerender(<PlanPage />);

    expect(eventsNamed(AnalyticsEvent.READING_PLAN_VIEWED)).toEqual([
      [AnalyticsEvent.READING_PLAN_VIEWED, { slug: SLUG, source: 'search' }],
    ]);
  });

  it('starts the plan for a signed-in reader, opens its run and records the start once', async () => {
    signedIn(true);
    renderPage();
    fireEvent.press(await screen.findByTestId('plan-start'));

    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith({
        pathname: '/plans/run/[subscriptionId]',
        params: { subscriptionId: mockRunId(1), earned: 'plan_started:1' },
      })
    );
    expect(eventsNamed(AnalyticsEvent.READING_PLAN_STARTED)).toEqual([
      [AnalyticsEvent.READING_PLAN_STARTED, { slug: SLUG, duration: 30 }],
    ]);
  });

  async function pressStartSignedOut() {
    signedIn(false);
    const view = renderPage();
    fireEvent.press(await screen.findByTestId('plan-start'));
    return view;
  }

  it('sends a signed-out reader to sign in with only the way back, starting nothing', async () => {
    const starts = countStarts();
    await pressStartSignedOut();

    expect(router.push).toHaveBeenCalledWith({
      pathname: '/auth/login',
      params: { returnTo: `/plans/${SLUG}` },
    });
    expect(starts.count).toBe(0);
    expect(eventsNamed(AnalyticsEvent.READING_PLAN_STARTED)).toHaveLength(0);
  });

  function pageFocusedAgain() {
    act(() => {
      for (const focus of mockFocused) focus();
    });
  }

  it('starts once after sign-in, replacing the page with day 1', async () => {
    const view = await pressStartSignedOut();
    const starts = countStarts();
    signedIn(true);
    view.rerender(<PlanPage />);
    pageFocusedAgain();

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith({
        pathname: '/plans/run/[subscriptionId]',
        params: { subscriptionId: mockRunId(1), earned: 'plan_started:1' },
      })
    );
    view.rerender(<PlanPage />);
    expect(starts.count).toBe(1);
  });

  it('starts nothing once the sign-in is closed without signing in, even after a later sign-in', async () => {
    const view = await pressStartSignedOut();
    const starts = countStarts();
    pageFocusedAgain();
    signedIn(true);
    view.rerender(<PlanPage />);

    await act(() => new Promise((resolve) => setTimeout(resolve, 500)));
    expect(starts.count).toBe(0);
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('starts a held plan on a page that opens signed in while the plan is still loading', async () => {
    holdPlanStart(SLUG);
    signedIn(true);
    const starts = countStarts();
    renderPage();

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith({
        pathname: '/plans/run/[subscriptionId]',
        params: { subscriptionId: mockRunId(1), earned: 'plan_started:1' },
      })
    );
    expect(starts.count).toBe(1);
  });

  it('forgets the start once the page waiting on the sign-in is gone', async () => {
    const view = await pressStartSignedOut();
    view.unmount();

    expect(takePlanStart(SLUG)).toBe(false);
  });

  it('starts nothing when the page is opened with start=1 in its link', async () => {
    signedIn(true);
    mockParams = { slug: SLUG, start: '1' };
    const starts = countStarts();
    renderPage();

    expect(await screen.findByTestId('plan-start')).toBeTruthy();
    expect(starts.count).toBe(0);
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('opens the existing run when the account signed in to already follows the plan', async () => {
    const view = await pressStartSignedOut();
    await fetch(`${BASE}/me`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slug: SLUG, today: TODAY }),
    });
    signedIn(true);
    view.rerender(<PlanPage />);

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith({
        pathname: '/plans/run/[subscriptionId]',
        params: { subscriptionId: mockRunId(1) },
      })
    );
    expect(eventsNamed(AnalyticsEvent.READING_PLAN_STARTED)).toHaveLength(0);
  });

  it('shows a running plan with Go to Today instead of Start Plan', async () => {
    signedIn(true);
    await fetch(`${BASE}/me`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slug: SLUG, today: TODAY }),
    });
    renderPage();

    expect(await screen.findByText('Go to Today')).toBeTruthy();
    expect(screen.getByText('Day 1 of 30')).toBeTruthy();
    expect(screen.queryByTestId('plan-start')).toBeNull();
  });

  it('shows a finished run as kept for reference, with a button to the run in progress', async () => {
    signedIn(true);
    const json = { 'Content-Type': 'application/json' };
    const start = () =>
      fetch(`${BASE}/me`, {
        method: 'POST',
        headers: json,
        body: JSON.stringify({ slug: SLUG, today: TODAY }),
      });
    await start();
    const ticks: [number, number][] = [
      [1, 0],
      [1, 1],
      [1, 2],
      ...Array.from({ length: 29 }, (_, i): [number, number] => [i + 2, 1]),
    ];
    for (const [day, position] of ticks) {
      await fetch(`${BASE}/me/${mockRunId(1)}/progress`, {
        method: 'PUT',
        headers: json,
        body: JSON.stringify({ day_number: day, position, completed: true, today: TODAY }),
      });
    }
    await start();
    mockParams = { slug: SLUG, source: 'completed', run: mockRunId(1) };
    renderPage();

    expect(await screen.findByText(/^Finished \S/)).toBeTruthy();
    expect(
      screen.getByText(
        "This is an earlier run, kept for reference. You're reading this plan again: Day 1 of 30."
      )
    ).toBeTruthy();
    expect(screen.queryByTestId('plan-start')).toBeNull();
    fireEvent.press(screen.getByText('Go to your current run (Day 1)'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/plans/run/[subscriptionId]',
      params: { subscriptionId: mockRunId(2) },
    });
  }, 30000);

  it('loads the plan again from Retry after a failed load', async () => {
    signedIn(true);
    server.use(
      http.get(
        `${BASE}/plans/:slug`,
        () =>
          HttpResponse.json(
            { error: 'INTERNAL_SERVER_ERROR', message: 'An unexpected error occurred' },
            { status: 500 }
          ),
        { once: true }
      )
    );
    renderPage();

    fireEvent.press(await screen.findByTestId('plans-retry'));

    expect(await screen.findByText('Start Plan')).toBeTruthy();
    expect(screen.getByRole('header', { name: 'The Gospels in 30 Days' })).toBeTruthy();
    expect(screen.queryByTestId('plans-retry')).toBeNull();
  });

  it('shows a sample of a day without starting anything', async () => {
    signedIn(true);
    const starts = countStarts();
    renderPage();
    fireEvent.press(await screen.findByTestId('plan-day-1'));

    expect(screen.getByText('Luke 1:5-25')).toBeTruthy();
    expect(screen.getByTestId('plan-sample-start')).toBeTruthy();
    fireEvent.press(screen.getByTestId('plan-sample-segment-1'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/bible/[bookId]/[chapterNumber]',
      params: { bookId: '42', chapterNumber: '1', verse: '5', endVerse: '25', mark: '1' },
    });
    expect(starts.count).toBe(0);
  });

  it('opens the devotional of a sampled day without starting anything', async () => {
    signedIn(false);
    const starts = countStarts();
    renderPage();
    fireEvent.press(await screen.findByTestId('plan-day-1'));
    fireEvent.press(screen.getByTestId('plan-sample-segment-0'));

    expect(router.push).toHaveBeenCalledWith({
      pathname: '/plans/devotional',
      params: { sample: SLUG, day: '1' },
    });
    expect(starts.count).toBe(0);
  });

  it('says a failed start changed nothing and keeps Start Plan', async () => {
    signedIn(true);
    server.use(
      http.post(`${BASE}/me`, () =>
        HttpResponse.json({ error: 'INTERNAL', message: 'boom' }, { status: 500 })
      )
    );
    renderPage();
    fireEvent.press(await screen.findByTestId('plan-start'));

    expect(
      await screen.findByText("Couldn't start the plan. Nothing was changed, so try again.")
    ).toBeTruthy();
    expect(screen.getByTestId('plan-start')).toBeTruthy();
    expect(router.push).not.toHaveBeenCalled();
  });

  it('says Reading Plans are not available on this account yet when the server refuses the start', async () => {
    signedIn(true);
    server.use(
      http.post(`${BASE}/me`, () =>
        HttpResponse.json({ error: 'FEATURE_DISABLED', message: 'not available' }, { status: 403 })
      )
    );
    renderPage();
    fireEvent.press(await screen.findByTestId('plan-start'));

    expect(
      await screen.findByText('Reading Plans are not available on this account yet.')
    ).toBeTruthy();
    expect(screen.getByTestId('plan-start')).toBeTruthy();
    expect(router.push).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('ends on the plan page with that message when the account signed in to is left off', async () => {
    const view = await pressStartSignedOut();
    server.use(
      http.post(`${BASE}/me`, () =>
        HttpResponse.json({ error: 'FEATURE_DISABLED', message: 'not available' }, { status: 403 })
      )
    );
    signedIn(true);
    view.rerender(<PlanPage />);
    pageFocusedAgain();

    expect(
      await screen.findByText('Reading Plans are not available on this account yet.')
    ).toBeTruthy();
    expect(router.replace).not.toHaveBeenCalled();
  });
  it('says it too when starting a finished plan again is refused', async () => {
    signedIn(true);
    const json = { 'Content-Type': 'application/json' };
    await fetch(`${BASE}/me`, {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ slug: SLUG, today: TODAY }),
    });
    const ticks: [number, number][] = [
      [1, 0],
      [1, 1],
      [1, 2],
      ...Array.from({ length: 29 }, (_, i): [number, number] => [i + 2, 1]),
    ];
    for (const [day, position] of ticks) {
      await fetch(`${BASE}/me/${mockRunId(1)}/progress`, {
        method: 'PUT',
        headers: json,
        body: JSON.stringify({ day_number: day, position, completed: true, today: TODAY }),
      });
    }
    server.use(
      http.post(`${BASE}/me`, () =>
        HttpResponse.json({ error: 'FEATURE_DISABLED', message: 'not available' }, { status: 403 })
      )
    );
    mockParams = { slug: SLUG, source: 'completed', run: mockRunId(1) };
    renderPage();
    fireEvent.press(await screen.findByText('Start Plan Again'));

    expect(
      await screen.findByText('Reading Plans are not available on this account yet.')
    ).toBeTruthy();
    expect(router.push).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
    expect(screen.getByTestId('plan-start')).toBeTruthy();
  }, 30000);

  it('keeps the usual failure message for a refusal that is not the flag', async () => {
    signedIn(true);
    server.use(
      http.post(`${BASE}/me`, () =>
        HttpResponse.json({ error: 'FORBIDDEN', message: 'no' }, { status: 403 })
      )
    );
    renderPage();
    fireEvent.press(await screen.findByTestId('plan-start'));

    await waitFor(() => expect(router.push).not.toHaveBeenCalled());
    expect(await screen.findByText(/Couldn't start the plan/)).toBeTruthy();
    expect(screen.queryByText('Reading Plans are not available on this account yet.')).toBeNull();
  });
});
