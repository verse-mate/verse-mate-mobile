import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { HttpResponse, http } from 'msw';
import type { ReactNode } from 'react';
import PlanSettingsScreen from '@/app/plans/run/[subscriptionId]/settings';
import { PlanProgressProvider } from '@/hooks/reading-plans/use-plan-progress';
import { analytics } from '@/lib/analytics/analytics';
import { AnalyticsEvent } from '@/lib/analytics/types';
import { resetMockReadingPlans } from '../../mocks/handlers/reading-plans.handlers';
import { server } from '../../mocks/server';

const BASE = 'http://localhost:4000/reading-plans';
const TODAY = '2026-12-08';
const SLUG = 'gospels-in-30-days';
const RUN = 'run-1';

let mockParams: Record<string, string | undefined> = {};

jest.mock('expo-router', () => ({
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

async function tick(dayNumber: number) {
  await fetch(`${BASE}/me/${RUN}/progress`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ day_number: dayNumber, position: 1, completed: true, today: TODAY }),
  });
}

function renderScreen() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <PlanProgressProvider today={() => TODAY}>{children}</PlanProgressProvider>
    </QueryClientProvider>
  );
  return render(<PlanSettingsScreen />, { wrapper: Wrapper });
}

beforeEach(() => {
  jest.clearAllMocks();
  resetMockReadingPlans();
  mockParams = { subscriptionId: RUN };
});

describe('plan settings', () => {
  it('shows the dates, the day and the share of the plan read', async () => {
    await startRun('2026-12-06');
    await tick(2);
    await tick(3);
    renderScreen();

    expect(await screen.findByText('Sun, Dec 6, 2026')).toBeTruthy();
    expect(screen.getByText('Mon, Jan 4, 2027')).toBeTruthy();
    expect(screen.getByText('Day 3 of 30 · 7% read')).toBeTruthy();
    expect(screen.getByText('2 of 30 days finished')).toBeTruthy();
  });

  it('stops the plan once confirmed, records it once and leaves for My Plans', async () => {
    await startRun('2026-12-06');
    renderScreen();

    fireEvent.press(await screen.findByTestId('plan-stop'));
    expect(
      screen.getByText(
        'Your progress in The Gospels in 30 Days will be lost, and its reminder turned off. Your badges and streak stay.'
      )
    ).toBeTruthy();
    fireEvent.press(screen.getByText('Stop plan'));

    await waitFor(() => expect(router.dismissTo).toHaveBeenCalledWith('/plans'));
    expect(eventsNamed(AnalyticsEvent.READING_PLAN_STOPPED)).toEqual([
      [AnalyticsEvent.READING_PLAN_STOPPED, { slug: SLUG, day: 3 }],
    ]);
    const list = await (await fetch(`${BASE}/me?today=${TODAY}`)).json();
    expect(list.active).toHaveLength(0);
  });

  it('keeps the plan when Keep reading is chosen', async () => {
    await startRun('2026-12-06');
    renderScreen();

    fireEvent.press(await screen.findByTestId('plan-stop'));
    fireEvent.press(screen.getByText('Keep reading'));

    const list = await (await fetch(`${BASE}/me?today=${TODAY}`)).json();
    expect(list.active).toHaveLength(1);
    expect(eventsNamed(AnalyticsEvent.READING_PLAN_STOPPED)).toHaveLength(0);
  });

  it('opens the stop confirmation when sent from the day menu', async () => {
    await startRun('2026-12-06');
    mockParams = { subscriptionId: RUN, stop: '1' };
    renderScreen();

    expect(await screen.findByText('Stop this plan?')).toBeTruthy();
  });

  it('says a failed stop left the plan in My Plans', async () => {
    await startRun('2026-12-06');
    server.use(
      http.delete(`${BASE}/me/:id`, () =>
        HttpResponse.json({ error: 'INTERNAL', message: 'boom' }, { status: 500 })
      )
    );
    renderScreen();

    fireEvent.press(await screen.findByTestId('plan-stop'));
    fireEvent.press(screen.getByText('Stop plan'));

    expect(
      await screen.findByText("Couldn't stop the plan. It's still in My Plans, so try again.")
    ).toBeTruthy();
    expect(router.dismissTo).not.toHaveBeenCalled();
    expect(eventsNamed(AnalyticsEvent.READING_PLAN_STOPPED)).toHaveLength(0);
  });
});
