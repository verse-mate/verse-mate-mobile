import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import type { ReactElement, ReactNode } from 'react';
import PlanDevotional from '@/app/plans/devotional';
import PlanDayScreen from '@/app/plans/run/[subscriptionId]';
import { PlanProgressProvider } from '@/hooks/reading-plans/use-plan-progress';
import {
  mockGospelsPlan,
  mockRunId,
  resetMockReadingPlans,
} from '../../mocks/handlers/reading-plans.handlers';
import { server } from '../../mocks/server';

const BASE = 'http://localhost:4000/reading-plans';
const TODAY = '2026-12-08';
const RUN = mockRunId(1);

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

function renderWithPlans(ui: ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <PlanProgressProvider today={() => TODAY}>{children}</PlanProgressProvider>
    </QueryClientProvider>
  );
  return render(ui, { wrapper: Wrapper });
}

beforeEach(async () => {
  jest.clearAllMocks();
  resetMockReadingPlans();
  await fetch(`${BASE}/me`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ slug: 'gospels-in-30-days', today: TODAY }),
  });
});

describe('a devotional day', () => {
  it('lists the devotional first, before the passages', async () => {
    mockParams = { subscriptionId: RUN, day: '1' };
    renderWithPlans(<PlanDayScreen />);

    const rows = await screen.findAllByTestId(/^plan-segment-/);
    expect(rows.map((row) => row.props.testID)).toEqual([
      'plan-segment-0',
      'plan-segment-1',
      'plan-segment-2',
    ]);
    expect(screen.getByText('Devotional')).toBeTruthy();
  });

  it('shows the devotional text followed by its credit, and Next opens the first passage', async () => {
    mockParams = { plan: RUN, day: '1', seg: '0' };
    renderWithPlans(<PlanDevotional />);

    expect(await screen.findByText('In the beginning was the Word.')).toBeTruthy();
    expect(screen.getByText('VerseMate')).toBeTruthy();
    expect(screen.queryByText('Prayer')).toBeNull();
    expect(screen.getByText('1 of 3 in today’s reading')).toBeTruthy();

    fireEvent.press(screen.getByTestId('plan-bar-next'));
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith({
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
      })
    );
  });
});

describe('a devotional that ends with a prayer', () => {
  const firstDay = mockGospelsPlan.days[0];
  const original = firstDay.devotional;

  beforeEach(() => {
    firstDay.devotional = {
      text: '# The Word\n\nIn the beginning was the Word.\n\n> Lord, let your Word dwell in us.',
      credit: 'VerseMate',
    };
  });

  afterEach(() => {
    firstDay.devotional = original;
  });

  it('shows the closing quote as the prayer, under its label', async () => {
    mockParams = { plan: RUN, day: '1', seg: '0' };
    renderWithPlans(<PlanDevotional />);

    const prayer = await screen.findByTestId('plan-devotional-prayer');
    expect(prayer).toHaveTextContent(/^Prayer/);
    expect(prayer).toHaveTextContent(/Lord, let your Word dwell in us\.$/);
    expect(screen.getByText('In the beginning was the Word.')).toBeTruthy();
  });
});

describe('the devotional of a sampled day', () => {
  it('shows the day’s devotional with no plan bar and records nothing', async () => {
    const writes: string[] = [];
    const listen = ({ request }: { request: Request }) => {
      if (request.method !== 'GET') writes.push(`${request.method} ${request.url}`);
    };
    server.events.on('request:start', listen);
    mockParams = { sample: 'gospels-in-30-days', day: '1' };
    renderWithPlans(<PlanDevotional />);

    expect(await screen.findByText('In the beginning was the Word.')).toBeTruthy();
    expect(screen.getByText('VerseMate')).toBeTruthy();
    expect(screen.getByText('Day 1 · The Gospels in 30 Days')).toBeTruthy();
    expect(screen.queryByTestId('plan-bar-next')).toBeNull();
    server.events.removeListener('request:start', listen);
    expect(writes).toEqual([]);
  });
});

describe('the devotional of a run that is no longer followed', () => {
  it.each([
    [
      'stopped on another phone',
      RUN,
      () => fetch(`${BASE}/me/${RUN}?today=${TODAY}`, { method: 'DELETE' }),
    ],
    ['not on this account', mockRunId(99), async () => {}],
  ])('opens My Plans with the notice for a run %s', async (_why, id, arrange) => {
    await arrange();
    mockParams = { plan: id, day: '1', seg: '0' };
    renderWithPlans(<PlanDevotional />);

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith('/plans?notice=no-longer-followed')
    );
    expect(screen.queryByTestId('plans-retry')).toBeNull();
  });
});
