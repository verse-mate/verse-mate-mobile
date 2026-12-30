import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { router } from 'expo-router';
import { HttpResponse, http } from 'msw';
import type { ReactNode } from 'react';
import { Dimensions, StyleSheet } from 'react-native';
import PlansHome from '@/app/plans/index';
import { Tabs } from '@/components/reading-plans/ui';
import { useAuth } from '@/contexts/AuthContext';
import { PlanProgressProvider } from '@/hooks/reading-plans/use-plan-progress';
import { announce } from '@/lib/announce';
import { changeLanguage, initI18n } from '@/lib/i18n';
import pt from '@/locales/pt.json';
import type { GetReadingPlansMeResponse } from '@/src/api/generated/types.gen';
import {
  mockRunId,
  resetMockReadingPlans,
  setMockReadingPlansAccount,
} from '../../mocks/handlers/reading-plans.handlers';
import { server } from '../../mocks/server';

const BASE = 'http://localhost:4000/reading-plans';
const TODAY = '2026-12-08';
type ListedRun = GetReadingPlansMeResponse['active'][number];
const JSON_HEADERS = { 'Content-Type': 'application/json' };

let mockParams: Record<string, string | undefined> = {};
let mockInFront = true;

jest.mock('expo-router', () => ({
  useFocusEffect: jest.fn(),
  useIsFocused: () => mockInFront,
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), setParams: jest.fn() },
  useLocalSearchParams: () => mockParams,
}));

jest.mock('@/lib/announce', () => ({ announce: jest.fn() }));

jest.mock('@/contexts/AuthContext', () => ({ useAuth: jest.fn() }));

jest.mock('@/components/bible/HamburgerMenu', () => ({ HamburgerMenu: () => null }));

jest.mock('@/components/reading-plans/covers', () => ({
  planCovers: { 'gospels-in-30-days': 1 },
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

const mockUseAuth = useAuth as jest.Mock;

const signIn = (isAuthenticated: boolean, isLoading = false) =>
  mockUseAuth.mockReturnValue({ isAuthenticated, isLoading });

function renderHome(isAuthenticated: boolean, { restoring = false, today = TODAY } = {}) {
  signIn(isAuthenticated, restoring);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <PlanProgressProvider today={() => today}>{children}</PlanProgressProvider>
    </QueryClientProvider>
  );
  return { ...render(<PlansHome />, { wrapper: Wrapper }), client };
}

async function search(query: string) {
  await findPlansOpen();
  fireEvent.changeText(screen.getByTestId('plans-search'), query);
  fireEvent(screen.getByTestId('plans-search'), 'submitEditing');
}

const findPlansOpen = () => screen.findByText('Popular');
const isOpen = (tab: string) =>
  screen.getByTestId(`plans-tab-${tab}`).props.accessibilityState.selected;

async function startPlan(today = TODAY) {
  await fetch(`${BASE}/me`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ slug: 'gospels-in-30-days', today }),
  });
}

function follow(...runs: Partial<ListedRun>[]) {
  server.use(
    http.get(`${BASE}/me`, () =>
      HttpResponse.json({
        active: runs.map((run, i) => ({
          subscription_id: mockRunId(i + 1),
          slug: `plan-${i + 1}`,
          title: `Plan ${i + 1}`,
          duration_days: 30,
          cover_style: 'ink',
          status: 'active',
          start_date: '2026-12-01',
          day_due: 8,
          completed_days: 3,
          progress_percent: 10,
          schedule: null,
          last_read_at: null,
          completed_at: null,
          ...run,
        })),
        completed: [],
        streak: { current: 0 },
      })
    )
  );
}

function answerLate() {
  let answer = () => {};
  const held = new Promise<void>((resolve) => {
    answer = resolve;
  });
  server.use(
    http.get(`${BASE}/me`, async () => {
      await held;
    })
  );
  return () => act(async () => answer());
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
  mockInFront = true;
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
    fireEvent.press(screen.getByTestId('plans-tab-my'));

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

    const row = await screen.findByTestId('plans-leading-gospels-in-30-days');
    expect(within(row).getByText('Day 6 of 30')).toBeTruthy();
    expect(within(row).getByRole('progressbar').props.accessibilityValue.now).toBe(20);
    expect(within(row).getByTestId('plan-cover-image')).toBeTruthy();
  });

  it('invites a reader with no plans to find one, and says none is finished yet', async () => {
    renderHome(true);
    await findPlansOpen();

    fireEvent.press(screen.getByTestId('plans-tab-my'));
    fireEvent.press(await screen.findByTestId('plans-find-a-plan'));
    expect(await findPlansOpen()).toBeTruthy();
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

    expect(await screen.findByTestId('plans-leading-gospels-in-30-days')).toBeTruthy();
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
    await waitFor(() => expect(isOpen('find')).toBe(true));

    fireEvent.press(await screen.findByTestId('plans-retry'));

    expect(await screen.findByText('Popular')).toBeTruthy();
  });

  describe('the tab it opens on', () => {
    const stays = async (tab: string) => {
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 50));
      });
      expect(isOpen(tab)).toBe(true);
      expect(announce).not.toHaveBeenCalled();
    };

    it('chooses at once from the plans it already holds, and says nothing', async () => {
      const first = renderHome(true);
      await findPlansOpen();
      first.unmount();
      jest.mocked(announce).mockClear();

      signIn(true);
      render(
        <QueryClientProvider client={first.client}>
          <PlanProgressProvider today={() => TODAY}>
            <PlansHome />
          </PlanProgressProvider>
        </QueryClientProvider>
      );

      expect(isOpen('find')).toBe(true);
      await stays('find');
    });

    it('waits on My Plans, then opens Find Plans for a reader with no plan and says so once', async () => {
      const arrive = answerLate();
      renderHome(true);
      expect(isOpen('my')).toBe(true);

      await arrive();

      await waitFor(() => expect(isOpen('find')).toBe(true));
      await findPlansOpen();
      expect(jest.mocked(announce).mock.calls).toEqual([['Find Plans']]);
      expect(router.push).not.toHaveBeenCalled();
      expect(router.replace).not.toHaveBeenCalled();
    });

    it.each([
      ['a tab', () => fireEvent.press(screen.getByTestId('plans-tab-my'))],
      [
        'anything else',
        () => {
          const { onStartShouldSetResponderCapture: touch } =
            screen.getByTestId('plans-home').props;
          act(() => expect(touch()).toBe(false));
        },
      ],
    ])('stays on My Plans when %s was touched before the plans came', async (_what, touch) => {
      const arrive = answerLate();
      renderHome(true);
      touch();

      await arrive();

      expect(await screen.findByTestId('plans-find-a-plan')).toBeTruthy();
      await stays('my');
    });

    it('stays on My Plans for a reader with a plan', async () => {
      await startPlan();
      renderHome(true);

      expect(await screen.findByTestId('plans-leading-gospels-in-30-days')).toBeTruthy();
      await stays('my');
    });

    it('opens Find Plans for a reader whose plans are all finished', async () => {
      await startPlan();
      await finishRun(mockRunId(1));
      renderHome(true);

      await waitFor(() => expect(isOpen('find')).toBe(true));
    }, 30000);

    it('stays on My Plans after a failure, also when Retry finds no plan', async () => {
      server.use(http.get(`${BASE}/me`, () => HttpResponse.error(), { once: true }));
      renderHome(true);

      fireEvent.press(await screen.findByTestId('plans-retry'));

      expect(await screen.findByTestId('plans-find-a-plan')).toBeTruthy();
      await stays('my');
    });

    it('shows no invitation while the sign-in is being restored, then Find Plans to a signed-out reader', () => {
      const home = renderHome(false, { restoring: true });
      expect(isOpen('my')).toBe(true);
      expect(screen.queryByText('Sign in to start a plan')).toBeNull();

      signIn(false);
      home.rerender(<PlansHome />);

      expect(isOpen('find')).toBe(true);
    });

    it('shows the plan of a signed-in reader once the sign-in is restored', async () => {
      await startPlan();
      const home = renderHome(false, { restoring: true });

      signIn(true);
      home.rerender(<PlansHome />);

      expect(await screen.findByTestId('plans-leading-gospels-in-30-days')).toBeTruthy();
      await stays('my');
    });

    it('chooses only once it is in front, from what is known then', async () => {
      mockInFront = false;
      const home = renderHome(true);
      await findPlansOpen();
      await startPlan();
      await act(() => home.client.refetchQueries());
      expect(announce).not.toHaveBeenCalled();

      mockInFront = true;
      home.rerender(<PlansHome />);

      expect(await screen.findByTestId('plans-leading-gospels-in-30-days')).toBeTruthy();
      await stays('my');
    });

    it.each([
      ['a reader with no plan, with its notice', true, 'You no longer follow that plan'],
      ['a signed-out reader, with its invitation', false, 'Sign in to start a plan'],
    ])(
      'opens My Plans when sent back to it from the page in front, for %s',
      async (_who, signedIn, words) => {
        mockInFront = false;
        const home = renderHome(signedIn);
        await findPlansOpen();

        mockInFront = true;
        mockParams = signedIn ? { notice: 'no-longer-followed' } : { tab: 'my' };
        home.rerender(<PlansHome />);

        expect(await screen.findByText(words)).toBeTruthy();
        await stays('my');
      }
    );

    it('opens the tab a link names and keeps it when the plans come', async () => {
      await startPlan();
      mockParams = { tab: 'find' };
      renderHome(true);

      expect(await findPlansOpen()).toBeTruthy();
      await stays('find');
    });

    it('keeps My Plans with its notice when the plans come after it', async () => {
      mockParams = { notice: 'no-longer-followed' };
      const arrive = answerLate();
      renderHome(true);

      await arrive();

      expect(await screen.findByText('You no longer follow that plan')).toBeTruthy();
      await stays('my');
    });

    it('opens a named tab while already open on another, and the same one again later', () => {
      const home = renderHome(false);
      expect(isOpen('find')).toBe(true);

      mockParams = { tab: 'my' };
      home.rerender(<PlansHome />);
      expect(screen.getByText('Sign in to start a plan')).toBeTruthy();

      fireEvent.press(screen.getByTestId('plans-tab-find'));
      expect(router.setParams).toHaveBeenCalledWith({ tab: undefined, notice: undefined });
      mockParams = {};
      home.rerender(<PlansHome />);
      expect(isOpen('find')).toBe(true);

      mockParams = { tab: 'my' };
      home.rerender(<PlansHome />);
      expect(isOpen('my')).toBe(true);
    });

    it('invites a signed-out reader whose link names Completed to sign in', () => {
      mockParams = { tab: 'completed' };
      renderHome(false);

      expect(isOpen('my')).toBe(true);
      expect(screen.getByText('Sign in to start a plan')).toBeTruthy();
    });
  });

  it('speaks the language of the reader', async () => {
    await initI18n();
    await changeLanguage('pt');
    try {
      follow(
        { slug: 'first', title: 'First', day_due: 12 },
        { slug: 'later', title: 'Later', start_date: '2027-01-04', completed_days: 0 }
      );
      server.use(
        http.get(`${BASE}/catalog`, () =>
          HttpResponse.json({
            language_code: 'en',
            shelves: ['by-theme', 'by-book'].map((slug) => ({
              slug,
              title: slug,
              plans: [1, 2, 3, 4].map((n) => ({
                slug: `${slug}-${n}`,
                title: `${slug} ${n}`,
                duration_days: 7,
                cover_style: 'ink',
              })),
            })),
          })
        )
      );
      renderHome(true);

      const leading = await screen.findByTestId('plans-leading-first');
      expect(within(leading).getByText('Dia 12 de 30')).toBeTruthy();
      expect(within(leading).getByText('Ir para hoje')).toBeTruthy();
      expect(screen.getByText(/^Começa em 4 de janeiro/)).toBeTruthy();

      fireEvent.press(screen.getByText('Buscar planos'));
      expect(await screen.findByText('Temas')).toBeTruthy();
      expect(screen.getByText('Ver todos')).toBeTruthy();
      expect(screen.getByText('Por livro')).toBeTruthy();
      expect(screen.getByLabelText('by-book 1, 7 dias')).toBeTruthy();
    } finally {
      await changeLanguage('en');
    }
  });

  describe('the tabs on a narrow phone', () => {
    const PHONE = Dimensions.get('window');
    afterEach(() => act(() => Dimensions.set({ window: PHONE })));

    it.each([
      [320, 1, 'auto'],
      [375, 1, 'auto'],
      [389, 1, 'auto'],
      [390, 1.3, 'auto'],
      [390, 1, 0],
      [1180, 1.3, 0],
    ])('at %d wide and text at %d give each name %s to start from', (width, fontScale, basis) => {
      Dimensions.set({ window: { ...PHONE, width, fontScale } });
      renderHome(false);

      const tab = screen.getByTestId('plans-tab-find');
      expect(StyleSheet.flatten(tab.props.style)).toMatchObject({ flexGrow: 1, flexBasis: basis });
    });

    it.each([
      ['en', 390, 199, 1.3],
      ['en', 375, 199, 1.3],
      ['es', 375, 241, 1.1],
      ['pt', 390, 250, 1.1],
      ['pt', 375, 250, 1.1],
      ['pt', 320, 250, 1],
    ])(
      'in %s at %d wide grow with the text, all alike, no further than the track holds',
      async (code, width, namesAtNormalSize, atLeast) => {
        await initI18n();
        await changeLanguage(code);
        try {
          Dimensions.set({ window: { ...PHONE, width, fontScale: 3 } });
          renderHome(true);

          const most = ['my', 'find', 'completed'].map(
            (key) =>
              within(screen.getByTestId(`plans-tab-${key}`)).getByText(/./).props
                .maxFontSizeMultiplier
          );
          const track = width - 32 - 8 - 8 - 3 * 4;
          expect(new Set(most).size).toBe(1);
          expect(most[0]).toBeGreaterThanOrEqual(atLeast);
          expect(most[0]).toBeLessThanOrEqual(1.3);
          expect(most[0] * namesAtNormalSize).toBeLessThanOrEqual(track);
        } finally {
          await changeLanguage('en');
        }
      }
    );

    it('gives the two long names of another page the same care', async () => {
      act(() => Dimensions.set({ window: { ...PHONE, width: 375, fontScale: 3 } }));
      render(
        <Tabs
          items={[
            { key: 'add', label: pt.memorize.tabs.add },
            { key: 'mine', label: pt.memorize.tabs.mine },
          ]}
          active="add"
          onChange={() => {}}
        />
      );

      const { maxFontSizeMultiplier } = screen.getByText(pt.memorize.tabs.add).props;
      expect(maxFontSizeMultiplier).toBeGreaterThan(1.05);
      expect(maxFontSizeMultiplier * 257).toBeLessThanOrEqual(375 - 32 - 8 - 4 - 2 * 4);
    });
  });

  it('grows the number of the streak no further than the title beside it', async () => {
    await startPlan();
    renderHome(true);

    const count = within(await screen.findByTestId('plans-streak')).getByText(/^\d+$/);
    expect(count.props.maxFontSizeMultiplier).toBe(1.3);
  });

  describe('the plan that leads', () => {
    it('leads with the first begun plan and lists the others, each opening its run', async () => {
      follow(
        { slug: 'later', title: 'Later', start_date: '2027-01-04', completed_days: 1 },
        { slug: 'first', title: 'First', day_due: 12 },
        { slug: 'second', title: 'Second' }
      );
      renderHome(true);

      const leading = await screen.findByTestId('plans-leading-first');
      expect(within(leading).getByText('Day 12 of 30')).toBeTruthy();
      expect(screen.getAllByTestId(/^plans-active-/).map((row) => row.props.testID)).toEqual([
        'plans-active-later',
        'plans-active-second',
      ]);
      const [later, second] = screen.getAllByTestId(/^plans-active-/);
      expect(within(later).getByText('Starts January 4')).toBeTruthy();
      expect(within(second).getByText('Day 8 of 30')).toBeTruthy();
      expect(within(second).getByRole('progressbar').props.accessibilityValue.now).toBe(10);
      fireEvent.press(within(leading).getByText('Go to Today'));
      expect(router.push).toHaveBeenLastCalledWith(`/plans/run/${mockRunId(2)}`);
      fireEvent.press(screen.getByTestId('plans-active-second'));
      expect(router.push).toHaveBeenLastCalledWith(`/plans/run/${mockRunId(3)}`);
    });

    it('leads with a plan that has not begun only when none has, with its date and no bar', async () => {
      follow({ slug: 'later', start_date: '2027-01-04', completed_days: 0 });
      renderHome(true, { today: '2026-12-28' });

      const leading = await screen.findByTestId('plans-leading-later');
      expect(within(leading).getByText('Starts January 4')).toBeTruthy();
      expect(within(leading).queryByRole('progressbar')).toBeNull();
      fireEvent.press(within(leading).getByText('Open Day 1'));
      expect(router.push).toHaveBeenLastCalledWith(`/plans/run/${mockRunId(1)}`);
    });

    it('takes a plan that starts today as begun', async () => {
      follow(
        { slug: 'later', start_date: '2026-12-09', completed_days: 0 },
        { slug: 'new', start_date: TODAY, day_due: 1, completed_days: 0, progress_percent: 0 }
      );
      renderHome(true);

      const leading = await screen.findByTestId('plans-leading-new');
      expect(within(leading).getByText('Day 1 of 30')).toBeTruthy();
      expect(within(leading).getByText('Go to Today')).toBeTruthy();
    });

    it('shows the bar of a plan that has not begun once one of its days is read', async () => {
      follow({ slug: 'later', start_date: '2027-01-04', completed_days: 1, progress_percent: 3 });
      renderHome(true, { today: '2026-12-28' });

      const leading = await screen.findByTestId('plans-leading-later');
      expect(within(leading).getByText('Starts January 4')).toBeTruthy();
      expect(within(leading).getByRole('progressbar').props.accessibilityValue.now).toBe(3);
    });
  });

  describe('offline, with plans already loaded', () => {
    afterEach(() => {
      onlineManager.setOnline(true);
    });

    it('keeps My Plans on screen when a refresh fails', async () => {
      await startPlan();
      const { client } = renderHome(true);
      await screen.findByTestId('plans-leading-gospels-in-30-days');
      onlineManager.setOnline(false);
      server.use(http.get(`${BASE}/me`, () => HttpResponse.error()));

      await act(async () => {
        await client.refetchQueries();
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      expect(screen.getByTestId('plans-leading-gospels-in-30-days')).toBeTruthy();
      expect(screen.queryByTestId('plans-retry')).toBeNull();
    });

    it('keeps the Find Plans shelves on screen when a refresh fails', async () => {
      const { client } = renderHome(true);
      await findPlansOpen();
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
