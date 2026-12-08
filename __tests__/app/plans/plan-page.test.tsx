import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { HttpResponse, http } from 'msw';
import type { ReactNode } from 'react';
import PlanPage from '@/app/plans/[slug]';
import { useAuth } from '@/contexts/AuthContext';
import { PlanProgressProvider } from '@/hooks/reading-plans/use-plan-progress';
import { analytics } from '@/lib/analytics/analytics';
import { AnalyticsEvent } from '@/lib/analytics/types';
import { mockRunId, resetMockReadingPlans } from '../../mocks/handlers/reading-plans.handlers';
import { server } from '../../mocks/server';

const BASE = 'http://localhost:4000/reading-plans';
const TODAY = '2026-12-08';
const SLUG = 'gospels-in-30-days';

let mockParams: Record<string, string | undefined> = {};

jest.mock('expo-router', () => ({
  useFocusEffect: jest.fn(),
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

  it('sends a signed-out reader to sign in with the pending start, starting nothing', async () => {
    signedIn(false);
    const starts = countStarts();
    renderPage();
    fireEvent.press(await screen.findByTestId('plan-start'));

    expect(router.push).toHaveBeenCalledWith({
      pathname: '/auth/login',
      params: { returnTo: `/plans/${SLUG}?start=1`, plan: 'The Gospels in 30 Days' },
    });
    expect(starts.count).toBe(0);
    expect(eventsNamed(AnalyticsEvent.READING_PLAN_STARTED)).toHaveLength(0);
  });

  it('starts once after sign-in returns with the pending start, replacing the page with day 1', async () => {
    signedIn(true);
    mockParams = { slug: SLUG, start: '1' };
    const starts = countStarts();
    const view = renderPage();

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith({
        pathname: '/plans/run/[subscriptionId]',
        params: { subscriptionId: mockRunId(1), earned: 'plan_started:1' },
      })
    );
    view.rerender(<PlanPage />);
    expect(starts.count).toBe(1);
    expect(router.setParams).toHaveBeenCalledWith({ start: undefined });
  });

  it('opens the existing run when the account signed in to already follows the plan', async () => {
    signedIn(true);
    await fetch(`${BASE}/me`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slug: SLUG, today: TODAY }),
    });
    mockParams = { slug: SLUG, start: '1' };
    renderPage();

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
});
