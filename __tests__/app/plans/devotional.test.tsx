import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { HttpResponse, http } from 'msw';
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

describe('a devotional with a quote', () => {
  const firstDay = mockGospelsPlan.days[0];
  const original = firstDay.devotional;
  const withText = (text: string) => {
    firstDay.devotional = { text, credit: 'VerseMate' };
  };

  afterEach(() => {
    firstDay.devotional = original;
  });

  it('shows the closing quote once, as the prayer under its label', async () => {
    withText('# The Word\n\nIn the beginning was the Word.\n\n> Lord, let your Word dwell in us.');
    mockParams = { plan: RUN, day: '1', seg: '0' };
    renderWithPlans(<PlanDevotional />);

    const prayer = await screen.findByTestId('plan-devotional-prayer');
    expect(prayer).toHaveTextContent(/^Prayer/);
    expect(prayer).toHaveTextContent(/Lord, let your Word dwell in us\.$/);
    expect(screen.getAllByText(/Lord, let your Word dwell in us/)).toHaveLength(1);
    expect(screen.getByText('In the beginning was the Word.')).toBeTruthy();
  });

  it('joins a prayer over several quoted lines without the quote marks', async () => {
    withText(
      '# The Word\n\nIn the beginning was the Word.\n\n> Lord, dwell in us\n>\n> and keep us.'
    );
    mockParams = { plan: RUN, day: '1', seg: '0' };
    renderWithPlans(<PlanDevotional />);

    const prayer = await screen.findByTestId('plan-devotional-prayer');
    expect(prayer).toHaveTextContent(/Prayer\s*Lord, dwell in us and keep us\.$/);
    expect(prayer).not.toHaveTextContent(/>/);
  });

  it('leaves a quote that does not close the text in the body, with no prayer', async () => {
    withText('# The Word\n\nIn the beginning.\n\n> A word in the middle.\n\nAfter the quote.');
    mockParams = { plan: RUN, day: '1', seg: '0' };
    renderWithPlans(<PlanDevotional />);

    expect(await screen.findByText('After the quote.')).toBeTruthy();
    expect(screen.getByText(/A word in the middle\./)).toBeTruthy();
    expect(screen.queryByTestId('plan-devotional-prayer')).toBeNull();
    expect(screen.queryByText('Prayer')).toBeNull();
  });
});

describe('the devotional of a sampled day', () => {
  const SAMPLE = 'gospels-in-30-days';
  const writes: string[] = [];

  beforeEach(() => {
    writes.length = 0;
    server.events.on('request:start', ({ request }) => {
      if (request.method !== 'GET') writes.push(`${request.method} ${request.url}`);
    });
  });

  afterEach(() => {
    server.events.removeAllListeners();
  });

  it('shows the day’s devotional with no plan bar and records nothing, even beside a run', async () => {
    mockParams = { sample: SAMPLE, day: '1', plan: RUN, seg: '0' };
    renderWithPlans(<PlanDevotional />);

    expect(await screen.findByText('In the beginning was the Word.')).toBeTruthy();
    expect(screen.getByText('VerseMate')).toBeTruthy();
    expect(screen.getByText('Day 1 · The Gospels in 30 Days')).toBeTruthy();
    await waitFor(() => expect(screen.queryByTestId('plan-bar-next')).toBeNull());
    expect(writes).toEqual([]);
  });

  it.each([
    ['a day with no devotional', '2'],
    ['a day past the plan’s end', '99'],
    ['no day', undefined],
  ])('says there is no devotional for %s', async (_case, day) => {
    mockParams = { sample: SAMPLE, day };
    renderWithPlans(<PlanDevotional />);

    expect(await screen.findByText('No devotional for this day')).toBeTruthy();
  });

  it('offers a retry when the plan fails to load, and shows the devotional after it', async () => {
    server.use(
      http.get(`${BASE}/plans/:slug`, () => HttpResponse.json({}, { status: 500 }), { once: true })
    );
    mockParams = { sample: SAMPLE, day: '1' };
    renderWithPlans(<PlanDevotional />);

    fireEvent.press(await screen.findByTestId('plans-retry'));
    expect(await screen.findByText('In the beginning was the Word.')).toBeTruthy();
  });

  it('goes back to the plan’s page when opened from a link', async () => {
    jest.mocked(router.canGoBack).mockReturnValueOnce(false);
    mockParams = { sample: SAMPLE, day: '1' };
    renderWithPlans(<PlanDevotional />);

    await screen.findByText('In the beginning was the Word.');
    fireEvent.press(screen.getByTestId('plans-back'));
    expect(router.replace).toHaveBeenCalledWith({
      pathname: '/plans/[slug]',
      params: { slug: SAMPLE },
    });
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
