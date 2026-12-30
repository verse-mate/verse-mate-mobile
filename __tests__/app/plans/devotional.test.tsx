import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { HttpResponse, http } from 'msw';
import type { ReactElement, ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import PlanDevotional from '@/app/plans/devotional';
import PlanDayScreen from '@/app/plans/run/[subscriptionId]';
import { PlanProgressProvider } from '@/hooks/reading-plans/use-plan-progress';
import { analytics } from '@/lib/analytics/analytics';
import { AnalyticsEvent } from '@/lib/analytics/types';
import { changeLanguage, initI18n } from '@/lib/i18n';
import {
  mockGospelsPlan,
  mockRunId,
  resetMockReadingPlans,
} from '../../mocks/handlers/reading-plans.handlers';
import { server } from '../../mocks/server';
import { deliberatePull, pull } from '../../utils/pull-on';

const BASE = 'http://localhost:4000/reading-plans';
const TODAY = '2026-12-08';
const RUN = mockRunId(1);

let mockCovered = 0;
jest.mock('@/contexts/BottomBarInsetContext', () => ({
  useCoveredBottom: () => mockCovered,
}));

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

  it('names the devotional in the app’s language', async () => {
    await initI18n();
    await changeLanguage('es');
    try {
      mockParams = { subscriptionId: RUN, day: '1' };
      renderWithPlans(<PlanDayScreen />);

      expect(await screen.findByText('Devocional')).toBeTruthy();
      expect(screen.queryByText('Devotional')).toBeNull();
      expect(screen.getAllByLabelText(/Devocional/)).toHaveLength(2);
      expect(screen.queryByLabelText(/Devotional/)).toBeNull();
    } finally {
      await changeLanguage('en');
    }
  });

  it('shows the devotional text followed by its credit, and Next opens the first passage', async () => {
    mockParams = { plan: RUN, day: '1', seg: '0' };
    renderWithPlans(<PlanDevotional />);

    expect(await screen.findByText('In the beginning was the Word.')).toBeTruthy();
    expect(screen.getByText('VerseMate')).toBeTruthy();
    expect(screen.queryByText('Meditation')).toBeNull();
    expect(screen.queryByTestId('plan-bar')).toBeNull();

    fireEvent.press(screen.getByText('Next: Luke 1:5-25'));
    await waitFor(() =>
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
      })
    );
  });
});

describe('a devotional with the audio player docked', () => {
  afterEach(() => {
    mockCovered = 0;
  });

  it('can be scrolled until its button is clear of the player', async () => {
    mockParams = { plan: RUN, day: '1', seg: '0' };
    mockCovered = 101;
    renderWithPlans(<PlanDevotional />);
    await screen.findByText('Next: Luke 1:5-25');

    const { contentContainerStyle } = screen.getByTestId('plan-devotional').props;
    expect(StyleSheet.flatten(contentContainerStyle).paddingBottom).toBeGreaterThan(101);
  });
});

describe('pulling on past the end of a devotional', () => {
  const size = (content: number) => {
    const scroll = screen.getByTestId('plan-devotional');
    fireEvent(scroll, 'layout', { nativeEvent: { layout: { height: 700 } } });
    fireEvent(scroll, 'contentSizeChange', 390, content);
    return scroll;
  };

  beforeEach(() => {
    mockParams = { plan: RUN, day: '1', seg: '0' };
  });

  it('ticks it and opens the first passage, once, however often it is pulled', async () => {
    const puts: string[] = [];
    server.events.on('request:start', ({ request }) => {
      if (request.method === 'PUT') puts.push(request.url);
    });
    renderWithPlans(<PlanDevotional />);
    await screen.findByText('Next: Luke 1:5-25');
    size(500);

    await pull(deliberatePull);
    await waitFor(() => expect(router.push).toHaveBeenCalledTimes(1));
    await pull(deliberatePull);
    fireEvent.press(screen.getByTestId('plan-next-reading'));
    await waitFor(() => expect(screen.getByTestId('plan-next-reading')).toBeEnabled());
    server.events.removeAllListeners();

    expect(router.push).toHaveBeenCalledTimes(1);

    expect(router.push).toHaveBeenCalledWith(
      expect.objectContaining({ params: expect.objectContaining({ bookId: '42', seg: '1' }) })
    );
    expect(puts).toHaveLength(1);
    expect(jest.mocked(analytics.track).mock.calls).toEqual([
      [
        AnalyticsEvent.READING_PLAN_SEGMENT_COMPLETED,
        { slug: 'gospels-in-30-days', day: 1, position: 0, how: 'read' },
      ],
    ]);
  });

  it('takes no pull or press while it is being saved', async () => {
    let save = () => {};
    const saved = new Promise<void>((resolve) => {
      save = resolve;
    });
    server.use(
      http.put(`${BASE}/me/:id/progress`, async () => {
        await saved;
      })
    );
    renderWithPlans(<PlanDevotional />);
    await screen.findByText('Next: Luke 1:5-25');
    size(500);

    await pull(deliberatePull);
    expect(screen.getByTestId('plan-next-reading')).toBeDisabled();
    await pull(deliberatePull, { release: false });
    expect(screen.queryByTestId('plan-pull-hint', { includeHiddenElements: true })).toBeNull();

    save();
    await waitFor(() => expect(router.push).toHaveBeenCalledTimes(1));
  });

  it('waits for a long text to be scrolled to its end', async () => {
    renderWithPlans(<PlanDevotional />);
    await screen.findByText('Next: Luke 1:5-25');
    const scroll = size(2000);

    await pull(deliberatePull);
    expect(screen.getByTestId('plan-next-reading')).toBeEnabled();
    expect(router.push).not.toHaveBeenCalled();

    fireEvent.scroll(scroll, { nativeEvent: { contentOffset: { x: 0, y: 1300 } } });
    await pull(deliberatePull);
    await waitFor(() => expect(router.push).toHaveBeenCalledTimes(1));
  });

  it('says a pull that could not be saved was undone, and stays', async () => {
    server.use(http.put(`${BASE}/me/:id/progress`, () => HttpResponse.json({}, { status: 500 })));
    renderWithPlans(<PlanDevotional />);
    await screen.findByText('Next: Luke 1:5-25');
    size(500);

    await pull(deliberatePull);

    expect(
      await screen.findByText("Couldn't save your check. It has been undone, so try again.")
    ).toBeTruthy();
    expect(router.push).not.toHaveBeenCalled();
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

  it('shows the closing quote once, as the Meditation under its label', async () => {
    withText(
      '# The Word\n\nIn the beginning was the Word.\n\n> Where will you make room for the Word?'
    );
    mockParams = { plan: RUN, day: '1', seg: '0' };
    renderWithPlans(<PlanDevotional />);

    const meditation = await screen.findByTestId('plan-devotional-meditation');
    expect(meditation).toHaveTextContent(/^Meditation/);
    expect(meditation).toHaveTextContent(/Where will you make room for the Word\?$/);
    expect(screen.getAllByText(/Where will you make room for the Word/)).toHaveLength(1);
    expect(screen.queryByText('Prayer')).toBeNull();
    expect(screen.getByText('In the beginning was the Word.')).toBeTruthy();
  });

  it('joins a Meditation over several quoted lines without the quote marks', async () => {
    withText(
      '# The Word\n\nIn the beginning was the Word.\n\n> Where will the Word\n>\n> dwell in you today?'
    );
    mockParams = { plan: RUN, day: '1', seg: '0' };
    renderWithPlans(<PlanDevotional />);

    const meditation = await screen.findByTestId('plan-devotional-meditation');
    expect(meditation).toHaveTextContent(/Meditation\s*Where will the Word dwell in you today\?$/);
    expect(meditation).not.toHaveTextContent(/>/);
  });

  it('leaves a quote that does not close the text in the body, with no Meditation', async () => {
    withText('# The Word\n\nIn the beginning.\n\n> A word in the middle.\n\nAfter the quote.');
    mockParams = { plan: RUN, day: '1', seg: '0' };
    renderWithPlans(<PlanDevotional />);

    expect(await screen.findByText('After the quote.')).toBeTruthy();
    expect(screen.getByText(/A word in the middle\./)).toBeTruthy();
    expect(screen.queryByTestId('plan-devotional-meditation')).toBeNull();
    expect(screen.queryByText('Meditation')).toBeNull();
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

  it('shows the day’s devotional with nothing to go on to and records nothing, even beside a run', async () => {
    mockParams = { sample: SAMPLE, day: '1', plan: RUN, seg: '0' };
    renderWithPlans(<PlanDevotional />);

    expect(await screen.findByText('In the beginning was the Word.')).toBeTruthy();
    expect(screen.getByText('VerseMate')).toBeTruthy();
    expect(screen.getByText('Day 1 · The Gospels in 30 Days')).toBeTruthy();
    await waitFor(() => expect(screen.queryByTestId('plan-next-reading')).toBeNull());
    await pull(deliberatePull, { release: false });
    expect(screen.queryByTestId('plan-pull-hint', { includeHiddenElements: true })).toBeNull();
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
      expect(router.dismissTo).toHaveBeenCalledWith('/plans?notice=no-longer-followed')
    );
    expect(screen.queryByTestId('plans-retry')).toBeNull();
  });
});
