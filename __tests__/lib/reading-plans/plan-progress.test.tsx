import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import i18next from 'i18next';
import { delay, HttpResponse, http } from 'msw';
import type { ReactNode } from 'react';
import { AppState, type AppStateStatus, type NativeEventSubscription } from 'react-native';
import {
  NO_LONGER_FOLLOWED_ROUTE,
  PlanProgressProvider,
  planActionFailureMessage,
  planLoadFailure,
  useCatchUp,
  useFollowsAPlan,
  useLeaveGoneRun,
  usePlanCatalog,
  usePlanDetail,
  usePlanList,
  usePlanRun,
  usePlanSearch,
  useSetSegment,
  useStartPlan,
  useStopPlan,
} from '@/hooks/reading-plans/use-plan-progress';
import { LanguageSettled } from '@/lib/i18n/app-language';
import * as reminders from '@/lib/notifications/plan-reminders';
import { planKeys } from '@/lib/reading-plans/query-keys';
import type { Run } from '@/lib/reading-plans/types';
import es from '@/locales/es.json';
import {
  MOCK_ACCOUNT,
  mockRunId,
  resetMockReadingPlans,
  SPANISH_TITLE,
  setMockReadingPlansAccount,
} from '../../mocks/handlers/reading-plans.handlers';
import { server } from '../../mocks/server';

jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => undefined | (() => void)) =>
    require('react').useEffect(effect, [effect]),
  router: { replace: jest.fn(), push: jest.fn(), back: jest.fn(), dismissTo: jest.fn() },
}));

const BASE = 'http://localhost:4000/reading-plans';
const TODAY = '2026-12-08';
const SLUG = 'gospels-in-30-days';

function testClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Number.POSITIVE_INFINITY },
      mutations: { retry: false },
    },
  });
}

function wrapper(client = testClient()) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <PlanProgressProvider today={() => TODAY}>{children}</PlanProgressProvider>
      </QueryClientProvider>
    );
  };
}

const wrongDate = () =>
  HttpResponse.json(
    { error: 'DATE_OUT_OF_RANGE', message: 'today is out of range' },
    { status: 400 }
  );
const serverFailure = () =>
  HttpResponse.json({ error: 'INTERNAL', message: 'boom' }, { status: 500 });

function renderPlanHooks() {
  return renderHook(
    () => ({
      list: usePlanList(),
      start: useStartPlan(),
      stop: useStopPlan(),
      catchUp: useCatchUp(),
      tick: useSetSegment(),
    }),
    { wrapper: wrapper() }
  );
}

async function startedRun() {
  const hooks = renderPlanHooks();
  await waitFor(() => expect(hooks.result.current.list.isSuccess).toBe(true));
  let subscriptionId = '';
  await act(async () => {
    const result = await hooks.result.current.start.mutateAsync(SLUG);
    if (result.kind !== 'started') throw new Error('expected a started run');
    subscriptionId = result.run.subscriptionId;
  });
  await waitFor(() => expect(hooks.result.current.list.data?.active).toHaveLength(1));
  return { hooks, subscriptionId };
}

beforeEach(() => {
  resetMockReadingPlans();
});

describe('reading plan progress', () => {
  it('starts a plan, lists it and reports the Plan Started badge', async () => {
    const hooks = renderPlanHooks();
    await waitFor(() => expect(hooks.result.current.list.isSuccess).toBe(true));

    let result: Awaited<ReturnType<typeof hooks.result.current.start.mutateAsync>> | undefined;
    await act(async () => {
      result = await hooks.result.current.start.mutateAsync(SLUG);
    });

    expect(result).toMatchObject({
      kind: 'started',
      run: { slug: SLUG, startDate: TODAY, durationDays: 30, dayDue: 1 },
      badgesEarned: [{ kind: 'plan_started', level: 1 }],
    });
    await waitFor(() =>
      expect(hooks.result.current.list.data?.active.map((r) => r.slug)).toEqual([SLUG])
    );
  });

  it('opens the open run when the plan is already running', async () => {
    const { hooks, subscriptionId } = await startedRun();

    let result: Awaited<ReturnType<typeof hooks.result.current.start.mutateAsync>> | undefined;
    await act(async () => {
      result = await hooks.result.current.start.mutateAsync(SLUG);
    });

    expect(result).toEqual({ kind: 'already-active', subscriptionId });
  });

  it('undoes a tick the server could not save and reports it', async () => {
    const { subscriptionId } = await startedRun();
    server.use(
      http.put(`${BASE}/me/:subscriptionId/progress`, async () => {
        await delay(50);
        return serverFailure();
      })
    );
    const { result } = renderHook(
      () => ({ run: usePlanRun(subscriptionId), tick: useSetSegment() }),
      { wrapper: wrapper() }
    );
    await waitFor(() => expect(result.current.run.isSuccess).toBe(true));

    let failure: unknown;
    act(() => {
      result.current.tick
        .mutateAsync({ subscriptionId, dayNumber: 1, position: 1, completed: true })
        .catch((error: unknown) => {
          failure = error;
        });
    });

    await waitFor(() => expect(result.current.run.data?.days[0].ticked).toEqual([1]));
    await waitFor(() => expect(failure).toBeDefined());
    await waitFor(() => expect(result.current.run.data?.days[0].ticked).toEqual([]));
    expect(planActionFailureMessage('tick', failure)).toBe('reading_plans.errors.tickFailed');
  });

  function slowProgress(
    failing: (position: number) => boolean,
    wait: (position: number) => number
  ) {
    server.use(
      http.put(`${BASE}/me/:subscriptionId/progress`, async ({ request }) => {
        const body = (await request.clone().json()) as { position: number };
        await delay(wait(body.position));
        if (failing(body.position)) return serverFailure();
        return undefined;
      })
    );
  }

  function heldProgress(failing: (position: number) => boolean) {
    const gates = new Map<number, { gate: Promise<void>; release: () => void }>();
    const gateFor = (position: number) => {
      let entry = gates.get(position);
      if (!entry) {
        let release = () => {};
        const gate = new Promise<void>((resolve) => {
          release = resolve;
        });
        entry = { gate, release };
        gates.set(position, entry);
      }
      return entry;
    };
    server.use(
      http.put(`${BASE}/me/:subscriptionId/progress`, async ({ request }) => {
        const body = (await request.clone().json()) as { position: number };
        await gateFor(body.position).gate;
        if (failing(body.position)) return serverFailure();
        return undefined;
      })
    );
    return (position: number) => gateFor(position).release();
  }

  function holdRunGet(subscriptionId: string) {
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let held = 0;
    server.use(
      http.get(`${BASE}/me/:subscriptionId`, async ({ params }) => {
        if (params.subscriptionId !== subscriptionId) return undefined;
        held += 1;
        await gate;
        return undefined;
      })
    );
    return { release: () => release(), held: () => held };
  }

  const isRunOf = (data: unknown, subscriptionId: string) =>
    (data as Run | undefined)?.subscriptionId === subscriptionId &&
    Array.isArray((data as Run).days);

  async function runWithTicks(subscriptionId: string, client = testClient()) {
    const hook = renderHook(
      () => ({
        run: usePlanRun(subscriptionId),
        plan: usePlanDetail(SLUG),
        tick: useSetSegment(),
      }),
      { wrapper: wrapper(client) }
    );
    await waitFor(() => expect(hook.result.current.run.isSuccess).toBe(true));
    await waitFor(() => expect(hook.result.current.plan.isSuccess).toBe(true));
    return hook;
  }

  const tickDay1 = (
    hook: Awaited<ReturnType<typeof runWithTicks>>,
    subscriptionId: string,
    position: number
  ) =>
    hook.result.current.tick
      .mutateAsync({ subscriptionId, dayNumber: 1, position, completed: true })
      .catch(() => null);

  it.each([
    ['the first fails after the second saved', 0, [1, 0]],
    ['the first saves and the second fails', 1, [0, 1]],
  ])('keeps the saved tick when two are in flight and %s', async (_order, failed, settleOrder) => {
    const { subscriptionId } = await startedRun();
    const releaseTick = heldProgress((position) => position === failed);
    const client = testClient();
    const hook = await runWithTicks(subscriptionId, client);
    const holdRunReload = holdRunGet(subscriptionId);
    const cachedTicks = () =>
      client
        .getQueryCache()
        .findAll({ predicate: (query) => isRunOf(query.state.data, subscriptionId) })
        .map((query) => (query.state.data as Run).days[0].ticked);

    const ticks: Promise<unknown>[] = [];
    act(() => {
      ticks[0] = tickDay1(hook, subscriptionId, 0);
    });
    await waitFor(() => expect(hook.result.current.run.data?.days[0].ticked).toEqual([0]));
    act(() => {
      ticks[1] = tickDay1(hook, subscriptionId, 1);
    });
    for (const position of settleOrder) {
      await act(async () => {
        releaseTick(position);
        await ticks[position];
      });
    }

    const saved = failed === 0 ? [1] : [0];
    expect(cachedTicks()).toEqual([saved]);

    holdRunReload.release();
    await act(() =>
      client.refetchQueries(
        { predicate: (query) => query.state.fetchStatus === 'fetching' },
        { cancelRefetch: false }
      )
    );
    expect(holdRunReload.held()).toBeGreaterThan(0);
    expect(client.isFetching()).toBe(0);
    expect(cachedTicks()).toEqual([saved]);
    await waitFor(() => expect(hook.result.current.run.data?.days[0].ticked).toEqual(saved));
  });

  it('marks a day complete while its last tick is still being saved', async () => {
    const { subscriptionId } = await startedRun();
    slowProgress(
      () => false,
      (position) => (position === 2 ? 200 : 0)
    );
    const hook = await runWithTicks(subscriptionId);
    await act(async () => {
      await tickDay1(hook, subscriptionId, 0);
      await tickDay1(hook, subscriptionId, 1);
    });

    let last: Promise<unknown> = Promise.resolve();
    act(() => {
      last = tickDay1(hook, subscriptionId, 2);
    });

    await waitFor(() => expect(hook.result.current.run.data?.days[0].complete).toBe(true));
    expect(hook.result.current.tick.isPending).toBe(true);
    await act(async () => {
      await last;
    });
  });

  it('refreshes My Plans after a tick that finishes no day, so the order follows the last read', async () => {
    const { hooks, subscriptionId } = await startedRun();
    expect(hooks.result.current.list.data?.active[0].lastReadAt).toBeNull();

    await act(async () => {
      await hooks.result.current.tick.mutateAsync({
        subscriptionId,
        dayNumber: 1,
        position: 0,
        completed: true,
      });
    });

    await waitFor(() =>
      expect(hooks.result.current.list.data?.active[0].lastReadAt).not.toBeNull()
    );
  });

  it('keeps a saved tick and marks the day complete from the server answer', async () => {
    const { subscriptionId } = await startedRun();
    const { result } = renderHook(
      () => ({ run: usePlanRun(subscriptionId), tick: useSetSegment() }),
      { wrapper: wrapper() }
    );
    await waitFor(() => expect(result.current.run.isSuccess).toBe(true));

    let answer: Awaited<ReturnType<typeof result.current.tick.mutateAsync>> | undefined;
    await act(async () => {
      for (const position of [0, 1]) {
        await result.current.tick.mutateAsync({
          subscriptionId,
          dayNumber: 1,
          position,
          completed: true,
        });
      }
      answer = await result.current.tick.mutateAsync({
        subscriptionId,
        dayNumber: 1,
        position: 2,
        completed: true,
      });
    });

    expect(answer).toMatchObject({ dayCompleted: true, planCompleted: false });
    await waitFor(() =>
      expect(result.current.run.data?.days[0]).toMatchObject({ complete: true, ticked: [0, 1, 2] })
    );
  });

  it('leaves the plan out of My Plans when Start fails on the server', async () => {
    server.use(http.post(`${BASE}/me`, serverFailure));
    const hooks = renderPlanHooks();
    await waitFor(() => expect(hooks.result.current.list.isSuccess).toBe(true));

    let failure: unknown;
    await act(async () => {
      failure = await hooks.result.current.start.mutateAsync(SLUG).catch((error) => error);
    });

    expect(planActionFailureMessage('start', failure)).toBe('reading_plans.errors.startFailed');
    expect(hooks.result.current.list.data?.active).toEqual([]);
  });

  it('tells the reader to check the date when Start is refused for a wrong date', async () => {
    server.use(http.post(`${BASE}/me`, wrongDate));
    const hooks = renderPlanHooks();
    await waitFor(() => expect(hooks.result.current.list.isSuccess).toBe(true));

    let failure: unknown;
    await act(async () => {
      failure = await hooks.result.current.start.mutateAsync(SLUG).catch((error) => error);
    });

    expect(planActionFailureMessage('start', failure)).toBe('reading_plans.errors.wrongDateAction');
    expect(hooks.result.current.list.data?.active).toEqual([]);
  });

  it('shows the check-your-date state with no Retry when My Plans loads with a wrong date', async () => {
    server.use(http.get(`${BASE}/me`, wrongDate));
    const { result } = renderHook(() => usePlanList(), { wrapper: wrapper() });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(planLoadFailure(result.current.error)).toBe('wrong-date');
  });

  it.each([
    ['the session guard', { name: 'Error', message: 'Invalid bearer token' }],
    ['the handler', { error: 'UNAUTHORIZED', message: 'Authentication required' }],
  ])('reads a 401 from %s as signed out', async (_from, body) => {
    server.use(http.get(`${BASE}/me`, () => HttpResponse.json(body, { status: 401 })));
    const { result } = renderHook(() => usePlanList(), { wrapper: wrapper() });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error?.code).toBe('unauthorized');
  });

  it('reads an unknown run as one this account does not have', async () => {
    const { result } = renderHook(() => usePlanRun(mockRunId(99)), { wrapper: wrapper() });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error?.code).toBe('run_not_found');
  });

  it("never shows one account's plans to the next account on this phone", async () => {
    await startedRun();
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: Number.POSITIVE_INFINITY } },
    });
    let account = MOCK_ACCOUNT;
    const Wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>
        <PlanProgressProvider today={() => TODAY} account={account}>
          {children}
        </PlanProgressProvider>
      </QueryClientProvider>
    );
    const hook = renderHook(() => usePlanList(), { wrapper: Wrapper });
    await waitFor(() => expect(hook.result.current.data?.active).toHaveLength(1));

    account = 'user-2';
    setMockReadingPlansAccount('user-2');
    hook.rerender({});

    expect(hook.result.current.data?.active ?? []).toEqual([]);
    await waitFor(() => expect(hook.result.current.data?.active).toEqual([]));
  });

  it('offers Retry when the catalog cannot load, and loads once the connection is back', async () => {
    server.use(http.get(`${BASE}/catalog`, () => HttpResponse.error()));
    const { result } = renderHook(() => usePlanCatalog(), { wrapper: wrapper() });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(planLoadFailure(result.current.error)).toBe('retry');

    server.resetHandlers();
    await act(async () => {
      await result.current.refetch();
    });
    expect(result.current.data?.shelves.length).toBeGreaterThan(0);
  });

  it('keeps the plan in My Plans when Stop fails', async () => {
    const { hooks, subscriptionId } = await startedRun();
    server.use(http.delete(`${BASE}/me/:subscriptionId`, serverFailure));

    let failure: unknown;
    await act(async () => {
      failure = await hooks.result.current.stop.mutateAsync(subscriptionId).catch((e) => e);
    });

    expect(planActionFailureMessage('stop', failure)).toBe('reading_plans.errors.stopFailed');
    expect(hooks.result.current.list.data?.active.map((r) => r.subscriptionId)).toEqual([
      subscriptionId,
    ]);
  });

  it('removes a stopped plan from My Plans', async () => {
    const { hooks, subscriptionId } = await startedRun();

    await act(async () => {
      await hooks.result.current.stop.mutateAsync(subscriptionId);
    });

    await waitFor(() => expect(hooks.result.current.list.data?.active).toEqual([]));
  });

  it("keeps the plan's dates when Catch Me Up fails", async () => {
    const { subscriptionId } = await startedRun();
    server.use(http.post(`${BASE}/me/:subscriptionId/catch-up`, serverFailure));
    const { result } = renderHook(
      () => ({ run: usePlanRun(subscriptionId), catchUp: useCatchUp() }),
      { wrapper: wrapper() }
    );
    await waitFor(() => expect(result.current.run.isSuccess).toBe(true));

    let failure: unknown;
    await act(async () => {
      failure = await result.current.catchUp.mutateAsync(subscriptionId).catch((e) => e);
    });

    expect(planActionFailureMessage('catchUp', failure)).toBe('reading_plans.errors.catchUpFailed');
    expect(result.current.run.data?.startDate).toBe(TODAY);
  });
});

function clientWith(today: () => string, account: () => string | null = () => MOCK_ACCOUNT) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Number.POSITIVE_INFINITY },
      mutations: { retry: false },
    },
  });
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <PlanProgressProvider today={today} account={account()}>
          {children}
        </PlanProgressProvider>
      </QueryClientProvider>
    );
  };
}

describe('when the local date changes while the app is open', () => {
  const TOMORROW = '2026-12-09';
  let listeners: ((state: AppStateStatus) => void)[] = [];

  beforeEach(() => {
    listeners = [];
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
      listeners.push(listener as (state: AppStateStatus) => void);
      return { remove: jest.fn() } as unknown as NativeEventSubscription;
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('moves the open plan to the new date on resume, and shows a tick made after it', async () => {
    const { subscriptionId } = await startedRun();
    let date = TODAY;
    const { result } = renderHook(
      () => ({ run: usePlanRun(subscriptionId), tick: useSetSegment() }),
      { wrapper: clientWith(() => date) }
    );
    await waitFor(() => expect(result.current.run.data?.today).toBe(TODAY));

    date = TOMORROW;
    act(() => {
      for (const listener of listeners) listener('active');
    });
    await waitFor(() => expect(result.current.run.data?.today).toBe(TOMORROW));

    await act(async () => {
      await result.current.tick.mutateAsync({
        subscriptionId,
        dayNumber: 2,
        position: 1,
        completed: true,
      });
    });
    expect(result.current.run.data?.days.find((d) => d.dayNumber === 2)?.ticked).toContain(1);
  });
});

describe('with the device offline', () => {
  afterEach(() => {
    onlineManager.setOnline(true);
  });

  it('undoes a tick and reports it instead of waiting for the connection', async () => {
    const { subscriptionId } = await startedRun();
    const { result } = renderHook(
      () => ({ run: usePlanRun(subscriptionId), tick: useSetSegment() }),
      { wrapper: wrapper() }
    );
    await waitFor(() => expect(result.current.run.isSuccess).toBe(true));
    onlineManager.setOnline(false);
    server.use(http.put(`${BASE}/me/:subscriptionId/progress`, () => HttpResponse.error()));

    let failure: unknown;
    act(() => {
      result.current.tick
        .mutateAsync({ subscriptionId, dayNumber: 1, position: 1, completed: true })
        .catch((error: unknown) => {
          failure = error;
        });
    });

    await waitFor(() => expect(failure).toBeDefined());
    expect(planActionFailureMessage('tick', failure)).toBe('reading_plans.errors.tickFailed');
    await waitFor(() => expect(result.current.run.data?.days[0].ticked).toEqual([]));
  });

  it('reports a failed Stop instead of stopping later on its own', async () => {
    const { hooks, subscriptionId } = await startedRun();
    onlineManager.setOnline(false);
    server.use(http.delete(`${BASE}/me/:subscriptionId`, () => HttpResponse.error()));

    let failure: unknown;
    act(() => {
      hooks.result.current.stop.mutateAsync(subscriptionId).catch((error: unknown) => {
        failure = error;
      });
    });

    await waitFor(() => expect(failure).toBeDefined());
    expect(planActionFailureMessage('stop', failure)).toBe('reading_plans.errors.stopFailed');
  });

  it('offers Retry on Find Plans instead of loading forever', async () => {
    onlineManager.setOnline(false);
    server.use(http.get(`${BASE}/catalog`, () => HttpResponse.error()));
    const { result } = renderHook(() => usePlanCatalog(), { wrapper: wrapper() });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(planLoadFailure(result.current.error)).toBe('retry');
  });
});

describe('switching accounts on this phone', () => {
  beforeEach(() => {
    jest.mocked(router.replace).mockClear();
    jest.mocked(router.dismissTo).mockClear();
  });

  function renderRunScreen(subscriptionId: string, account: () => string | null) {
    return renderHook(
      () => {
        const run = usePlanRun(subscriptionId);
        return { run, gone: useLeaveGoneRun(subscriptionId, run.error) };
      },
      { wrapper: clientWith(() => TODAY, account) }
    );
  }

  it("does not tell the next account that the last account's plan was stopped", async () => {
    const { subscriptionId } = await startedRun();
    let account: string | null = MOCK_ACCOUNT;
    const screen = renderRunScreen(subscriptionId, () => account);
    await waitFor(() => expect(screen.result.current.run.isSuccess).toBe(true));

    account = null;
    setMockReadingPlansAccount(null);
    screen.rerender({});
    account = 'user-2';
    setMockReadingPlansAccount('user-2');
    screen.rerender({});

    await waitFor(() => expect(screen.result.current.run.fetchStatus).toBe('idle'));
    expect(router.dismissTo).not.toHaveBeenCalledWith(NO_LONGER_FOLLOWED_ROUTE);
    expect(router.dismissTo).toHaveBeenCalledWith('/plans');
  });

  it('keeps the run open when the same account signs back in', async () => {
    const { subscriptionId } = await startedRun();
    let account: string | null = MOCK_ACCOUNT;
    const screen = renderRunScreen(subscriptionId, () => account);
    await waitFor(() => expect(screen.result.current.run.isSuccess).toBe(true));

    account = null;
    screen.rerender({});
    account = MOCK_ACCOUNT;
    screen.rerender({});

    await waitFor(() => expect(screen.result.current.run.isSuccess).toBe(true));
    expect(screen.result.current.gone).toBe(false);
    expect(router.dismissTo).not.toHaveBeenCalled();
  });

  it('opens the next account’s run on a screen that stayed open from the last account', async () => {
    const { subscriptionId } = await startedRun();
    let account: string | null = 'user-2';
    const reader = renderHook(
      ({ id }: { id: string }) => usePlanRun(id, { enabled: id.length > 0 }),
      {
        wrapper: clientWith(
          () => TODAY,
          () => account
        ),
        initialProps: { id: '' },
      }
    );

    account = null;
    reader.rerender({ id: '' });
    account = MOCK_ACCOUNT;
    reader.rerender({ id: '' });
    expect(reader.result.current.fetchStatus).toBe('idle');
    reader.rerender({ id: subscriptionId });

    await waitFor(() => expect(reader.result.current.data?.subscriptionId).toBe(subscriptionId));
  });

  it('sends a signed-out reader who opened a run to the plans home, once nobody is known to be signed in', async () => {
    const { subscriptionId } = await startedRun();
    setMockReadingPlansAccount(null);
    let signedOut = false;
    const client = testClient();
    const screen = renderHook(
      () => {
        const run = usePlanRun(subscriptionId);
        return { run, gone: useLeaveGoneRun(subscriptionId, run.error) };
      },
      {
        wrapper: ({ children }: { children: ReactNode }) => (
          <QueryClientProvider client={client}>
            <PlanProgressProvider today={() => TODAY} signedOut={signedOut}>
              {children}
            </PlanProgressProvider>
          </QueryClientProvider>
        ),
      }
    );
    await waitFor(() => expect(screen.result.current.run.isError).toBe(true));
    expect(router.dismissTo).not.toHaveBeenCalled();

    signedOut = true;
    screen.rerender({});
    expect(screen.result.current.gone).toBe(true);
    expect(router.dismissTo).toHaveBeenCalledWith('/plans?tab=my');
  });

  it.each([
    ['the server fails for a signed-out reader', 500, null],
    ['the reader signs out with their run open', 401, MOCK_ACCOUNT],
  ])('stays on the run when %s', async (_case, status, openedBy) => {
    server.use(
      http.get(`${BASE}/me/:subscriptionId`, () =>
        HttpResponse.json({ error: 'X', message: 'x' }, { status })
      )
    );
    let account = openedBy;
    const client = testClient();
    const screen = renderHook(
      () => {
        const run = usePlanRun('run-1');
        return { run, gone: useLeaveGoneRun('run-1', run.error) };
      },
      {
        wrapper: ({ children }: { children: ReactNode }) => (
          <QueryClientProvider client={client}>
            <PlanProgressProvider today={() => TODAY} account={account} signedOut={!account}>
              {children}
            </PlanProgressProvider>
          </QueryClientProvider>
        ),
      }
    );
    account = null;
    screen.rerender({});

    await waitFor(() => expect(screen.result.current.run.isError).toBe(true));
    expect(screen.result.current.gone).toBe(false);
    expect(router.dismissTo).not.toHaveBeenCalled();
  });

  it('opens the run once a restored session names its account', async () => {
    const { subscriptionId } = await startedRun();
    let account: string | null = null;
    const screen = renderRunScreen(subscriptionId, () => account);

    account = MOCK_ACCOUNT;
    screen.rerender({});

    await waitFor(() =>
      expect(screen.result.current.run.data?.subscriptionId).toBe(subscriptionId)
    );
    expect(screen.result.current.gone).toBe(false);
    expect(router.dismissTo).not.toHaveBeenCalled();
  });
});

describe('the language of the plans', () => {
  const ENGLISH_TITLE = 'The Gospels in 30 Days';
  const speak = (code: string) => act(async () => void (await i18next.changeLanguage(code)));

  beforeAll(() => {
    i18next.addResourceBundle('es', 'translation', es);
  });
  afterEach(async () => {
    jest.restoreAllMocks();
    await speak('en');
  });

  function renderReader(client = testClient(), subscriptionId = '') {
    return renderHook(
      () => ({
        catalog: usePlanCatalog(),
        search: usePlanSearch('gospels'),
        plan: usePlanDetail(SLUG),
        list: usePlanList(),
        run: usePlanRun(subscriptionId),
        start: useStartPlan(),
        tick: useSetSegment(),
        catchUp: useCatchUp(),
        follows: useFollowsAPlan(),
      }),
      { wrapper: wrapper(client) }
    );
  }

  const titles = ({
    catalog,
    search,
    plan,
    list,
    run,
  }: ReturnType<typeof renderReader>['result']['current']) => [
    catalog.data?.shelves[0].plans[0].title,
    search.data?.[0]?.title,
    plan.data?.title,
    list.data?.active[0]?.title,
    run.data?.title,
  ];

  /** Started three days before TODAY, with nothing read: two days are missed */
  async function runWithMissedDays(): Promise<string> {
    const started = await fetch(`${BASE}/me`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slug: SLUG, today: '2026-12-05' }),
    });
    return (await started.json()).run.subscription_id;
  }

  const allIn = (title: string) => Array(5).fill(title);

  it('follows the app when its language changes, on every answer that names a plan', async () => {
    const { subscriptionId } = await startedRun();
    const { result } = renderReader(testClient(), subscriptionId);
    await waitFor(() => expect(titles(result.current)).toEqual(allIn(ENGLISH_TITLE)));

    await speak('es');

    await waitFor(() => expect(titles(result.current)).toEqual(allIn(SPANISH_TITLE)));
    expect(result.current.run.data?.days[1].title).toBe('Lucas 2');
  });

  it.each([
    ['es-MX', 'es'],
    ['it', 'en'],
  ])('on a phone in %s asks for the plans in the language of the words', async (code, asked) => {
    await speak(code);
    const languages = new Set<string | null>();
    server.use(
      http.get(`${BASE}/*`, ({ request }) => {
        languages.add(new URL(request.url).searchParams.get('lang'));
      })
    );
    const { result } = renderReader();

    await waitFor(() => expect(result.current.plan.isSuccess).toBe(true));
    expect([...languages]).toEqual([asked]);
  });

  it('does not ask for the plans before the language of the app is known', async () => {
    let settled = false;
    let asked = 0;
    server.use(
      http.get(`${BASE}/*`, () => {
        asked += 1;
      })
    );
    const inner = wrapper();
    const { result, rerender } = renderHook(() => usePlanCatalog(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <LanguageSettled.Provider value={settled}>{inner({ children })}</LanguageSettled.Provider>
      ),
    });
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect([asked, result.current.isPending]).toEqual([0, true]);

    settled = true;
    rerender({});
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
  });

  it('shows a day ticked in Spanish as ticked in English too', async () => {
    const { subscriptionId } = await startedRun();
    const { result } = renderReader(testClient(), subscriptionId);
    await waitFor(() => expect(result.current.run.isSuccess).toBe(true));
    await speak('es');
    await waitFor(() => expect(result.current.run.data?.title).toBe(SPANISH_TITLE));

    await act(async () => {
      await result.current.tick.mutateAsync({
        subscriptionId,
        dayNumber: 2,
        position: 1,
        completed: true,
      });
    });
    await waitFor(() => expect(result.current.list.data?.active[0].completedDays).toBe(1));
    server.use(http.get(`${BASE}/me/:subscriptionId`, () => HttpResponse.error()));
    await speak('en');

    expect(result.current.run.data?.title).toBe(ENGLISH_TITLE);
    expect(result.current.run.data?.days[1]).toMatchObject({ complete: true, ticked: [1] });
  });

  it('gets a started plan back in the language of the app', async () => {
    await speak('es');
    const { result } = renderReader();

    await act(async () => void (await result.current.start.mutateAsync(SLUG)));

    await waitFor(() => expect(result.current.start.data).toBeDefined());
    expect(result.current.start.data).toMatchObject({ run: { title: SPANISH_TITLE } });
  });

  it('gets Catch Me Up back in the language of the app', async () => {
    const subscriptionId = await runWithMissedDays();
    await speak('es');
    const { result } = renderReader(testClient(), subscriptionId);

    await act(async () => void (await result.current.catchUp.mutateAsync(subscriptionId)));

    await waitFor(() => expect(result.current.catchUp.data?.title).toBe(SPANISH_TITLE));
  });

  it.each(['catchUp', 'tick'] as const)(
    'does not bring the old words back when %s answers after the language changed',
    async (action) => {
      const subscriptionId = await runWithMissedDays();
      const { result } = renderReader(testClient(), subscriptionId);
      await waitFor(() => expect(result.current.run.isSuccess).toBe(true));
      const late = async () => void (await delay(150));
      server.use(
        http.post(`${BASE}/me/:subscriptionId/catch-up`, late),
        http.put(`${BASE}/me/:subscriptionId/progress`, late)
      );
      const sync = jest.spyOn(reminders, 'syncPlanReminder');
      const refresh = jest.spyOn(reminders, 'refreshPlanReminders');

      act(() => {
        if (action === 'catchUp') result.current.catchUp.mutate(subscriptionId);
        else
          result.current.tick.mutate({
            subscriptionId,
            dayNumber: 2,
            position: 1,
            completed: true,
          });
      });
      await speak('es');
      await waitFor(() => expect(result.current.run.data?.title).toBe(SPANISH_TITLE));
      server.use(http.get(`${BASE}/me/:subscriptionId`, () => HttpResponse.error()));

      await waitFor(() => expect(result.current[action].isSuccess).toBe(true));
      expect(result.current.run.data?.title).toBe(SPANISH_TITLE);
      expect(sync).not.toHaveBeenCalled();
      expect(refresh).toHaveBeenCalled();
    }
  );

  it.each(['catchUp', 'tick'] as const)(
    'shows a %s saved while the plan was loading in the new language',
    async (action) => {
      const subscriptionId = await runWithMissedDays();
      const { result } = renderReader(testClient(), subscriptionId);
      await waitFor(() => expect(result.current.run.isSuccess).toBe(true));
      const before = await (
        await fetch(`${BASE}/me/${subscriptionId}?today=${TODAY}&lang=es`)
      ).json();
      const late = async () => void (await delay(100));
      server.use(
        http.post(`${BASE}/me/:subscriptionId/catch-up`, late),
        http.put(`${BASE}/me/:subscriptionId/progress`, late),
        http.get(
          `${BASE}/me/:subscriptionId`,
          async () => {
            await delay(200);
            return HttpResponse.json(before);
          },
          { once: true }
        )
      );

      act(() => {
        if (action === 'catchUp') result.current.catchUp.mutate(subscriptionId);
        else
          result.current.tick.mutate({
            subscriptionId,
            dayNumber: 2,
            position: 1,
            completed: true,
          });
      });
      await speak('es');
      await waitFor(() => expect(result.current[action].isSuccess).toBe(true));
      await act(() => new Promise((resolve) => setTimeout(resolve, 250)));

      const run = result.current.run.data;
      expect(run?.title).toBe(SPANISH_TITLE);
      if (action === 'catchUp') expect(run?.missedDays).toEqual([]);
      else expect(run?.days[1].ticked).toEqual([1]);
    }
  );

  it('loads the plan in the new language without waiting for a second, slower tick', async () => {
    const subscriptionId = await runWithMissedDays();
    const { result } = renderReader(testClient(), subscriptionId);
    await waitFor(() => expect(result.current.run.isSuccess).toBe(true));
    let ticks = 0;
    server.use(
      http.put(`${BASE}/me/:subscriptionId/progress`, async () => {
        ticks += 1;
        await delay(ticks === 1 ? 50 : 2000);
      }),
      http.get(`${BASE}/me/:subscriptionId`, async () => void (await delay(150)))
    );

    act(() => {
      for (const dayNumber of [1, 2])
        result.current.tick.mutate({ subscriptionId, dayNumber, position: 1, completed: true });
    });
    await speak('es');

    await waitFor(() => expect(result.current.run.data?.title).toBe(SPANISH_TITLE), {
      timeout: 1000,
    });
    expect(result.current.tick.isPending).toBe(true);
  });

  it('does not keep a plan started in the old language as the new one', async () => {
    const client = testClient();
    const { result } = renderReader(client);
    await waitFor(() => expect(result.current.list.isSuccess).toBe(true));
    server.use(http.post(`${BASE}/me`, async () => void (await delay(100))));
    const sync = jest.spyOn(reminders, 'syncPlanReminder');

    act(() => result.current.start.mutate(SLUG));
    await speak('es');
    await waitFor(() => expect(result.current.start.isSuccess).toBe(true));

    const cached = client
      .getQueriesData<Run>({ queryKey: planKeys.me })
      .filter(([key]) => key.includes('run') && key.includes('es'))
      .map(([, run]) => run?.title);
    expect(cached).not.toContain(ENGLISH_TITLE);
    expect(sync).not.toHaveBeenCalled();
  });

  it("does not take another account's plans for this reader's when the list fails to load", async () => {
    const client = testClient();
    await runWithMissedDays();
    const other = renderReader(client);
    await waitFor(() => expect(other.result.current.follows).toBe(true));
    const followed = other.result.current.list.data;
    other.unmount();
    expect(followed?.active).toHaveLength(1);
    client.clear();
    client.setQueryData(planKeys.list('someone-else', TODAY, 'es'), followed);
    server.use(http.get(`${BASE}/me`, () => HttpResponse.error()));
    const { result } = renderReader(client);

    await waitFor(() => expect(result.current.list.isError).toBe(true));
    expect(result.current.follows).toBe(false);
  });

  it('offers Retry when the language changes with no connection, and still knows a plan is followed', async () => {
    const { subscriptionId } = await startedRun();
    const { result } = renderReader(testClient(), subscriptionId);
    await waitFor(() => expect(result.current.follows).toBe(true));
    server.use(http.get(`${BASE}/*`, () => HttpResponse.error()));

    await speak('es');

    await waitFor(() => expect(result.current.run.isError).toBe(true));
    await waitFor(() => expect(result.current.list.isError).toBe(true));
    expect(result.current.run.data).toBeUndefined();
    expect(planLoadFailure(result.current.run.error)).toBe('retry');
    expect(result.current.follows).toBe(true);

    server.resetHandlers();
    await act(async () => void (await result.current.run.refetch()));
    expect(result.current.run.data?.title).toBe(SPANISH_TITLE);
  });
});
