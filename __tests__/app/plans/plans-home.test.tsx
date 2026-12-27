import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { router } from 'expo-router';
import { HttpResponse, http } from 'msw';
import type { ReactNode } from 'react';
import PlansHome from '@/app/plans/index';
import { useAuth } from '@/contexts/AuthContext';
import { PlanProgressProvider } from '@/hooks/reading-plans/use-plan-progress';
import {
  mockRunId,
  resetMockReadingPlans,
  setMockReadingPlansAccount,
} from '../../mocks/handlers/reading-plans.handlers';
import { server } from '../../mocks/server';

const BASE = 'http://localhost:4000/reading-plans';
const TODAY = '2026-12-08';
const JSON_HEADERS = { 'Content-Type': 'application/json' };

let mockParams: Record<string, string | undefined> = {};

jest.mock('expo-router', () => ({
  useFocusEffect: jest.fn(),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: () => mockParams,
}));

jest.mock('@/contexts/AuthContext', () => ({ useAuth: jest.fn() }));

jest.mock('@/components/bible/HamburgerMenu', () => ({ HamburgerMenu: () => null }));

jest.mock('@/components/reading-plans/covers', () => ({
  planCovers: { 'gospels-in-30-days': 1 },
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

const mockUseAuth = useAuth as jest.Mock;

function renderHome(isAuthenticated: boolean) {
  mockUseAuth.mockReturnValue({ isAuthenticated });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <PlanProgressProvider today={() => TODAY}>{children}</PlanProgressProvider>
    </QueryClientProvider>
  );
  return { ...render(<PlansHome />, { wrapper: Wrapper }), client };
}

async function search(query: string) {
  fireEvent.press(screen.getByTestId('plans-tab-find'));
  await screen.findByText('Popular');
  fireEvent.changeText(screen.getByTestId('plans-search'), query);
  fireEvent(screen.getByTestId('plans-search'), 'submitEditing');
}

async function startPlan() {
  await fetch(`${BASE}/me`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ slug: 'gospels-in-30-days', today: TODAY }),
  });
}

async function finishRun(run: string) {
  const ticks: [number, number][] = [
    [1, 0],
    [1, 1],
    [1, 2],
    ...Array.from({ length: 29 }, (_, i): [number, number] => [i + 2, 1]),
  ];
  for (const [day, position] of ticks) {
    await fetch(`${BASE}/me/${run}/progress`, {
      method: 'PUT',
      headers: JSON_HEADERS,
      body: JSON.stringify({ day_number: day, position, completed: true, today: TODAY }),
    });
  }
}

beforeEach(() => {
  jest.clearAllMocks();
  resetMockReadingPlans();
  mockParams = {};
});

describe('Reading Plans home', () => {
  it('finds plans by a typed word, each result with its title and length, and opens one', async () => {
    renderHome(true);
    await search('gospels');

    const result = await screen.findByTestId('plans-result-gospels-in-30-days');
    expect(within(result).getByText('The Gospels in 30 Days')).toBeTruthy();
    expect(within(result).getByText('30 days')).toBeTruthy();
    expect(screen.getByText('1 plan')).toBeTruthy();
    fireEvent.press(result);
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/plans/[slug]',
      params: { slug: 'gospels-in-30-days', source: 'search' },
    });
  });

  it('shows the cover picture on a plan card and search result, and the colour block for a plan without one', async () => {
    renderHome(true);
    fireEvent.press(screen.getByTestId('plans-tab-find'));

    const gospels = (await screen.findAllByTestId('plans-card-gospels-in-30-days'))[0];
    expect(within(gospels).getByTestId('plan-cover-image')).toBeTruthy();
    const psalms = screen.getByTestId('plans-card-psalms-in-30-days');
    expect(within(psalms).queryByTestId('plan-cover-image')).toBeNull();

    await search('gospels');
    const result = await screen.findByTestId('plans-result-gospels-in-30-days');
    expect(within(result).getByTestId('plan-cover-image')).toBeTruthy();
  });

  it('says no plan matches and clears back to the shelves', async () => {
    renderHome(true);
    await search('sabbath rest');

    expect(await screen.findByText('No plans match "sabbath rest"')).toBeTruthy();
    fireEvent.press(screen.getByTestId('plans-no-match-clear'));
    expect(await screen.findByText('Popular')).toBeTruthy();
    expect(screen.getByTestId('plans-search').props.value).toBe('');
  });

  it('invites a signed-out reader to sign in, with only My Plans and Find Plans', () => {
    renderHome(false);

    expect(screen.getByText('Sign in to start a plan')).toBeTruthy();
    expect(screen.queryByTestId('plans-tab-completed')).toBeNull();
    fireEvent.press(screen.getByTestId('plans-sign-in'));
    expect(router.push).toHaveBeenCalledWith('/auth/login');
  });

  it('invites the reader to sign in again once the server refuses the session', async () => {
    setMockReadingPlansAccount(null);
    renderHome(true);

    expect(await screen.findByText('Sign in to start a plan')).toBeTruthy();
    expect(screen.queryByTestId('plans-retry')).toBeNull();
    expect(screen.queryByTestId('plans-tab-completed')).toBeNull();
  });

  it('shows an active plan with 6 of 30 days read at 20 percent', async () => {
    const json = { 'Content-Type': 'application/json' };
    await fetch(`${BASE}/me`, {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ slug: 'gospels-in-30-days', today: '2026-12-03' }),
    });
    for (const day of [2, 3, 4, 5, 6, 7]) {
      await fetch(`${BASE}/me/${mockRunId(1)}/progress`, {
        method: 'PUT',
        headers: json,
        body: JSON.stringify({ day_number: day, position: 1, completed: true, today: TODAY }),
      });
    }
    renderHome(true);

    const row = await screen.findByTestId('plans-active-gospels-in-30-days');
    expect(within(row).getByText('Day 6 of 30')).toBeTruthy();
    expect(within(row).getByRole('progressbar').props.accessibilityValue.now).toBe(20);
    expect(within(row).getByTestId('plan-cover-image')).toBeTruthy();
  });

  it('invites a reader with no plans to find one, and says none is finished yet', async () => {
    renderHome(true);

    fireEvent.press(await screen.findByTestId('plans-find-a-plan'));
    expect(await screen.findByText('Popular')).toBeTruthy();
    fireEvent.press(screen.getByTestId('plans-tab-completed'));
    expect(screen.getByText('No plans finished yet')).toBeTruthy();
  });

  it('asks to check the device date instead of offering Retry when the date is refused', async () => {
    server.use(
      http.get(`${BASE}/me`, () =>
        HttpResponse.json({ error: 'DATE_OUT_OF_RANGE', message: 'out of range' }, { status: 400 })
      )
    );
    renderHome(true);

    expect(await screen.findByText("Check your device's date")).toBeTruthy();
    expect(screen.queryByTestId('plans-retry')).toBeNull();
  });

  it('says a plan stopped elsewhere is no longer followed, above the reader’s plans', async () => {
    mockParams = { notice: 'no-longer-followed' };
    renderHome(true);

    expect(await screen.findByText('You no longer follow that plan')).toBeTruthy();
    expect(
      screen.getByText(
        'It was stopped on another device, so its reminder has been turned off here.'
      )
    ).toBeTruthy();
  });

  it('says no word of a reminder when it was a notice about a friend that led here', async () => {
    mockParams = { notice: 'not-followed' };
    renderHome(true);

    expect(await screen.findByText('You no longer follow that plan')).toBeTruthy();
    expect(screen.queryByText(/reminder/)).toBeNull();
  });

  it('lists each finished run with its finish date, the same plan finished twice listed twice', async () => {
    await startPlan();
    await finishRun(mockRunId(1));
    await startPlan();
    await finishRun(mockRunId(2));
    renderHome(true);

    fireEvent.press(await screen.findByTestId('plans-tab-completed'));

    const latest = await screen.findByTestId(`plans-completed-${mockRunId(2)}`);
    const earlier = screen.getByTestId(`plans-completed-${mockRunId(1)}`);
    for (const row of [latest, earlier]) {
      expect(within(row).getByText('The Gospels in 30 Days')).toBeTruthy();
      expect(within(row).getByText(/^Finished \S/)).toBeTruthy();
      expect(within(row).getByTestId('plan-cover-image')).toBeTruthy();
    }
    expect(screen.getAllByText('The Gospels in 30 Days')).toHaveLength(2);
    fireEvent.press(earlier);
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/plans/[slug]',
      params: { slug: 'gospels-in-30-days', source: 'completed', run: mockRunId(1) },
    });
  }, 30000);

  it('loads My Plans again from Retry after a failed load', async () => {
    await startPlan();
    server.use(
      http.get(
        `${BASE}/me`,
        () =>
          HttpResponse.json(
            { error: 'INTERNAL_SERVER_ERROR', message: 'An unexpected error occurred' },
            { status: 500 }
          ),
        { once: true }
      )
    );
    renderHome(true);

    fireEvent.press(await screen.findByTestId('plans-retry'));

    expect(await screen.findByTestId('plans-active-gospels-in-30-days')).toBeTruthy();
    expect(screen.queryByTestId('plans-retry')).toBeNull();
  });

  it('loads Find Plans again from Retry after a failed load', async () => {
    server.use(
      http.get(
        `${BASE}/catalog`,
        () =>
          HttpResponse.json(
            { error: 'INTERNAL_SERVER_ERROR', message: 'An unexpected error occurred' },
            { status: 500 }
          ),
        { once: true }
      )
    );
    renderHome(true);
    fireEvent.press(screen.getByTestId('plans-tab-find'));

    fireEvent.press(await screen.findByTestId('plans-retry'));

    expect(await screen.findByText('Popular')).toBeTruthy();
  });

  describe('offline, with plans already loaded', () => {
    afterEach(() => {
      onlineManager.setOnline(true);
    });

    it('keeps My Plans on screen when a refresh fails', async () => {
      await startPlan();
      const { client } = renderHome(true);
      await screen.findByTestId('plans-active-gospels-in-30-days');
      onlineManager.setOnline(false);
      server.use(http.get(`${BASE}/me`, () => HttpResponse.error()));

      await act(async () => {
        await client.refetchQueries();
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      expect(screen.getByTestId('plans-active-gospels-in-30-days')).toBeTruthy();
      expect(screen.queryByTestId('plans-retry')).toBeNull();
    });

    it('keeps the Find Plans shelves on screen when a refresh fails', async () => {
      const { client } = renderHome(true);
      fireEvent.press(screen.getByTestId('plans-tab-find'));
      await screen.findByText('Popular');
      onlineManager.setOnline(false);
      server.use(http.get(`${BASE}/catalog`, () => HttpResponse.error()));

      await act(async () => {
        await client.refetchQueries();
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      expect(screen.getByText('Popular')).toBeTruthy();
      expect(screen.queryByTestId('plans-retry')).toBeNull();
    });
  });
});
