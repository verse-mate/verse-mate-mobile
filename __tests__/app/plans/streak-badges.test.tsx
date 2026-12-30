import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { router } from 'expo-router';
import { HttpResponse, http } from 'msw';
import type { ReactElement, ReactNode } from 'react';
import BadgesView from '@/app/plans/badges';
import StreakView from '@/app/plans/streak';
import { DayCompleteModal } from '@/components/reading-plans/moments';
import { PlanProgressProvider } from '@/hooks/reading-plans/use-plan-progress';
import * as tokenStorage from '@/lib/auth/token-storage';
import {
  resetBadgeActivity,
  setBadgeActivityOwner,
  syncBadgeActivity,
} from '@/lib/badges/activity';
import type { Run } from '@/lib/reading-plans/types';
import { seedBadgeActivityServer } from '../../mocks/handlers/badge-activity.handlers';
import { mockRunId, resetMockReadingPlans } from '../../mocks/handlers/reading-plans.handlers';
import { server } from '../../mocks/server';

const BASE = 'http://localhost:4000/reading-plans';
const TODAY = '2026-12-08';

jest.mock('expo-router', () => ({
  useFocusEffect: jest.fn(),
  router: {
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
    dismissTo: jest.fn(),
    canGoBack: jest.fn(() => true),
  },
  useLocalSearchParams: () => ({}),
}));

// The Badges page also counts the account's own marks; these tests are about the plan badges
jest.mock('@/hooks/bible/use-bookmarks', () => ({
  useBookmarks: () => ({ bookmarks: [{ id: 1 }, { id: 2 }, { id: 3 }] }),
}));
jest.mock('@/hooks/bible/use-notes', () => ({ useNotes: () => ({ notes: [] }) }));
jest.mock('@/hooks/bible/use-highlights', () => ({
  useHighlights: () => ({ allHighlights: Array.from({ length: 12 }, (_, id) => ({ id })) }),
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

function renderView(view: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <PlanProgressProvider today={() => TODAY}>{children}</PlanProgressProvider>
    </QueryClientProvider>
  );
  return render(view, { wrapper: Wrapper });
}

async function startRun(startDate: string) {
  await fetch(`${BASE}/me`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ slug: 'gospels-in-30-days', today: startDate }),
  });
}

async function finishDay(dayNumber: number, positions: number[], today: string) {
  for (const position of positions) {
    await fetch(`${BASE}/me/${mockRunId(1)}/progress`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ day_number: dayNumber, position, completed: true, today }),
    });
  }
}

const readDays = () => [
  ...new Set(
    screen
      .UNSAFE_queryAllByProps({ accessible: true })
      .map((node) => node.props.accessibilityLabel as string | undefined)
      .filter((label): label is string => !!label && label.endsWith(', read'))
  ),
];

beforeEach(() => {
  jest.clearAllMocks();
  resetMockReadingPlans();
});

describe('streak view', () => {
  it('shows two days in a row, the best streak and both days read this week', async () => {
    await startRun('2026-12-07');
    await finishDay(1, [0, 1, 2], '2026-12-07');
    await finishDay(2, [1], TODAY);
    renderView(<StreakView />);

    const view = await screen.findByTestId('plans-streak-view');
    expect(within(view).getAllByText('2')).toHaveLength(2);
    expect(within(view).getByText('days in a row')).toBeTruthy();
    expect(within(view).getByText('best streak')).toBeTruthy();
    expect(readDays()).toEqual(['Monday, Dec 7, read', 'Tuesday, Dec 8, read']);
    expect(
      within(view).getByText(
        'A day counts when you finish at least one plan day. Read today to keep it going.'
      )
    ).toBeTruthy();
    fireEvent.press(within(view).getByTestId('plans-streak-badges'));
    expect(router.replace).toHaveBeenCalledWith('/plans/badges');
  });

  it('says how to start a streak before any plan day is finished', async () => {
    renderView(<StreakView />);

    const view = await screen.findByTestId('plans-streak-view');
    expect(within(view).getAllByText('0')).toHaveLength(2);
    expect(
      within(view).getByText(
        'Finish a plan day to start your streak. Each day you finish at least one plan day counts.'
      )
    ).toBeTruthy();
    expect(readDays()).toHaveLength(0);
  });
});

describe('day complete dialog', () => {
  const run = {
    slug: 'gospels-in-30-days',
    title: 'The Gospels in 30 Days',
    durationDays: 30,
    days: [1, 2, 3].map((dayNumber) => ({
      dayNumber,
      date: '2026-12-07',
      title: `Day ${dayNumber}`,
      complete: dayNumber <= 2,
      ticked: [],
    })),
  } as unknown as Run;

  it('shows the streak the finished day belongs to, with the week', async () => {
    await startRun('2026-12-07');
    await finishDay(1, [0, 1, 2], '2026-12-07');
    await finishDay(2, [1], TODAY);
    renderView(
      <DayCompleteModal run={run} dayNumber={2} onContinue={jest.fn()} onBack={jest.fn()} />
    );

    const streak = await screen.findByTestId('plan-day-complete-streak');
    expect(within(streak).getByText('2-day streak')).toBeTruthy();
    expect(readDays()).toEqual(['Monday, Dec 7, read', 'Tuesday, Dec 8, read']);
    expect(screen.getByText('Day 2 complete')).toBeTruthy();
  });
});

describe('badges view', () => {
  it('shows no plan badge earned yet and offers to find a plan', async () => {
    renderView(<BadgesView />);

    const started = await screen.findByTestId('plans-badge-plan_started');
    expect(within(started).getByText('Start a plan')).toBeTruthy();
    expect(within(started).getByLabelText('Not earned yet')).toBeTruthy();
    expect(
      within(screen.getByTestId('plans-badge-plan_completed')).getByText('Finish a plan')
    ).toBeTruthy();
    expect(
      within(screen.getByTestId('plans-badge-streak')).getByText('Read 7 days in a row')
    ).toBeTruthy();
    fireEvent.press(screen.getByTestId('plans-badges-find'));
    expect(router.dismissTo).toHaveBeenCalledWith({ pathname: '/plans', params: { tab: 'find' } });
  });

  it('shows the progress to the next level after the first plan is started', async () => {
    await startRun(TODAY);
    renderView(<BadgesView />);

    const started = await screen.findByTestId('plans-badge-plan_started');
    expect(within(started).getByText('1 plan')).toBeTruthy();
    expect(within(started).getByLabelText('Bronze')).toBeTruthy();
    expect(within(started).getByText('Bronze').props.adjustsFontSizeToFit).toBe(true);
    expect(started.props.accessibilityLabel).toBe('Plan Started, Bronze, 1 plan, 2 more to Silver');
    expect(screen.queryByTestId('plans-badges-find')).toBeNull();
  });

  it('is platinum, with no next level, past 25 finished plans', async () => {
    server.use(
      http.get(`${BASE}/me/badges`, () =>
        HttpResponse.json({
          badges: [
            { kind: 'plan_started', count: 27, level: 25, next_level: null, remaining: null },
            { kind: 'plan_completed', count: 26, level: 25, next_level: null, remaining: null },
          ],
        })
      )
    );
    renderView(<BadgesView />);

    const finished = await screen.findByTestId('plans-badge-plan_completed');
    expect(within(finished).getByText('26 plans')).toBeTruthy();
    expect(finished.props.accessibilityLabel).toBe('Plan Completed, Platinum, 26 plans');
  });

  it("counts the account's own marks, each with its level", async () => {
    renderView(<BadgesView />);

    const highlights = await screen.findByTestId('plans-badge-highlights');
    expect(highlights.props.accessibilityLabel).toBe(
      'Highlights, Silver, 12 highlights, 38 more to Gold'
    );
    expect(screen.getByTestId('plans-badge-bookmarks').props.accessibilityLabel).toBe(
      'Bookmarks, Bronze, 3 bookmarks, 7 more to Silver'
    );
    expect(screen.getByTestId('plans-badge-notes').props.accessibilityLabel).toBe(
      'Notes, Not earned yet, Write a note'
    );
    expect(screen.getByTestId('plans-badges-earned').props.children).toBe('2 of 9 badges earned');
  });

  it('opens what a badge is for and its four levels when the badge is tapped', async () => {
    renderView(<BadgesView />);

    fireEvent.press(await screen.findByTestId('plans-badge-highlights'));
    const details = await screen.findByTestId('plans-badge-details');
    expect(within(details).getByText('Highlight verses as you read.')).toBeTruthy();
    expect(within(details).getByText('38 more to Gold')).toBeTruthy();
    expect(within(details).getByTestId('plans-badge-step-bronze').props.accessibilityLabel).toBe(
      'Bronze, 1 highlight, Earned'
    );
    expect(within(details).getByTestId('plans-badge-step-silver').props.accessibilityLabel).toBe(
      'Silver, 10 highlights, Earned'
    );
    expect(within(details).getByTestId('plans-badge-step-gold').props.accessibilityLabel).toBe(
      'Gold, 50 highlights, 38 to go'
    );
    expect(within(details).getByTestId('plans-badge-step-platinum').props.accessibilityLabel).toBe(
      'Platinum, 100 highlights, 88 to go'
    );
  });

  it('shows Whole Bible levels in percent in the details', async () => {
    renderView(<BadgesView />);

    fireEvent.press(await screen.findByTestId('plans-badge-whole_bible'));
    const details = await screen.findByTestId('plans-badge-details');
    expect(within(details).getByTestId('plans-badge-step-bronze').props.accessibilityLabel).toBe(
      'Bronze, 10% read, 10% to go'
    );
  });

  it('shows the words the account looked up on another device when it opens', async () => {
    const token = jest.spyOn(tokenStorage, 'getAccessToken').mockResolvedValue('token-v');
    act(() => setBadgeActivityOwner('v'));
    await act(() => syncBadgeActivity());
    seedBadgeActivityServer('token-v', { words_looked_up: ['G26'] });
    renderView(<BadgesView />);

    await waitFor(() =>
      expect(screen.getByTestId('plans-badge-word_study').props.accessibilityLabel).not.toContain(
        'Not earned yet'
      )
    );
    token.mockRestore();
    resetBadgeActivity();
  });

  it('shows Whole Bible, Listener and Word Study as not started', async () => {
    renderView(<BadgesView />);

    expect((await screen.findByTestId('plans-badge-whole_bible')).props.accessibilityLabel).toBe(
      'Whole Bible, Not earned yet, Read a chapter'
    );
    expect(screen.getByTestId('plans-badge-listener').props.accessibilityLabel).toBe(
      'Listener, Not earned yet, Listen to a chapter'
    );
    expect(screen.getByTestId('plans-badge-word_study').props.accessibilityLabel).toBe(
      'Word Study, Not earned yet, Look up a word'
    );
  });
});
