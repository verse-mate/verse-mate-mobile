import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { delay, HttpResponse, http } from 'msw';
import type { ReactNode } from 'react';
import {
  PlanProgressProvider,
  planActionFailureMessage,
  planLoadFailure,
  useCatchUp,
  usePlanCatalog,
  usePlanList,
  usePlanRun,
  useSetSegment,
  useStartPlan,
  useStopPlan,
} from '@/hooks/reading-plans/use-plan-progress';
import {
  MOCK_ACCOUNT,
  mockRunId,
  resetMockReadingPlans,
  setMockReadingPlansAccount,
} from '../../mocks/handlers/reading-plans.handlers';
import { server } from '../../mocks/server';

const BASE = 'http://localhost:4000/reading-plans';
const TODAY = '2026-12-08';
const SLUG = 'gospels-in-30-days';

function wrapper() {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Number.POSITIVE_INFINITY },
      mutations: { retry: false },
    },
  });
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
