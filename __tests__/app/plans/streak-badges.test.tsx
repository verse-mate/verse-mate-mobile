import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { router } from 'expo-router';
import { HttpResponse, http } from 'msw';
import type { ReactElement, ReactNode } from 'react';
import BadgesView from '@/app/plans/badges';
import StreakView from '@/app/plans/streak';
import { PlanProgressProvider } from '@/hooks/reading-plans/use-plan-progress';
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

describe('badges view', () => {
  it('shows no badge earned yet and offers to find a plan', async () => {
    renderView(<BadgesView />);

    expect(await screen.findByText('Start your first plan to earn it.')).toBeTruthy();
    expect(screen.getByText('Finish your first plan to earn it.')).toBeTruthy();
    fireEvent.press(screen.getByTestId('plans-badges-find'));
    expect(router.dismissTo).toHaveBeenCalledWith({ pathname: '/plans', params: { tab: 'find' } });
  });

  it('shows the progress to the next level after the first plan is started', async () => {
    await startRun(TODAY);
    renderView(<BadgesView />);

    const started = await screen.findByTestId('plans-badge-plan_started');
    expect(within(started).getByText('Level 1 · 1 plan started')).toBeTruthy();
    expect(within(started).getByText('2 more to the next level')).toBeTruthy();
    expect(within(started).getByLabelText('2 more to level 3')).toBeTruthy();
    expect(within(started).queryByText('Highest level reached')).toBeNull();
    expect(screen.queryByTestId('plans-badges-find')).toBeNull();
  });

  it('says the highest level is reached past 25 finished plans, with no next level', async () => {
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
    expect(within(finished).getByText('Level 25 · 26 plans finished')).toBeTruthy();
    expect(within(finished).getByText('Highest level reached')).toBeTruthy();
    expect(within(finished).queryByText(/more to/)).toBeNull();
  });
});
