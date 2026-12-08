import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import {
  createContext,
  createElement,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
} from 'react';
import { removePlanReminder, syncPlanReminder } from '@/lib/notifications/plan-reminders';
import { isRunGone, type PlanStoreError } from '@/lib/reading-plans/errors';
import {
  apiPlanProgressStore,
  fetchPlanCatalog,
  fetchPlanDetail,
  localToday,
  type PlanProgressStore,
  searchPlans,
} from '@/lib/reading-plans/progress-store';
import { planKeys } from '@/lib/reading-plans/query-keys';
import type { PlanDetail, Run, SegmentChange } from '@/lib/reading-plans/types';

export {
  planActionFailureMessage,
  planLoadFailure,
} from '@/lib/reading-plans/errors';

type PlanProgressContextValue = {
  store: PlanProgressStore;
  today: () => string;
  account: string | null;
};

const defaultToday = () => localToday();

const PlanProgressContext = createContext<PlanProgressContextValue>({
  store: apiPlanProgressStore,
  today: defaultToday,
  account: null,
});

export function PlanProgressProvider({
  store = apiPlanProgressStore,
  today = defaultToday,
  account = null,
  children,
}: {
  store?: PlanProgressStore;
  today?: () => string;
  account?: string | null;
  children: ReactNode;
}) {
  const value = useMemo(() => ({ store, today, account }), [store, today, account]);
  return createElement(PlanProgressContext.Provider, { value }, children);
}

export { planKeys } from '@/lib/reading-plans/query-keys';

type Enabled = { enabled?: boolean };

const isQueryOfRun = (queryKey: readonly unknown[], subscriptionId: string) =>
  queryKey.includes('run') && queryKey.includes(subscriptionId);

function refreshPlansExcept(queryClient: QueryClient, subscriptionId: string) {
  return queryClient.invalidateQueries({
    queryKey: planKeys.me,
    predicate: (query) => !isQueryOfRun(query.queryKey, subscriptionId),
  });
}

export const NO_LONGER_FOLLOWED_ROUTE = '/plans?notice=no-longer-followed';

export function useLeaveGoneRun(subscriptionId: string, error: unknown): boolean {
  const queryClient = useQueryClient();
  const gone = isRunGone(error);
  useEffect(() => {
    if (!gone) return;
    void removePlanReminder(subscriptionId).catch(() => {});
    void refreshPlansExcept(queryClient, subscriptionId);
    router.replace(NO_LONGER_FOLLOWED_ROUTE);
  }, [gone, queryClient, subscriptionId]);
  return gone;
}

export function usePlanCatalog(lang?: string) {
  return useQuery<Awaited<ReturnType<typeof fetchPlanCatalog>>, PlanStoreError>({
    queryKey: planKeys.catalog(lang),
    queryFn: () => fetchPlanCatalog(lang),
  });
}

export function usePlanSearch(q: string, lang?: string) {
  const query = q.trim();
  return useQuery<Awaited<ReturnType<typeof searchPlans>>, PlanStoreError>({
    queryKey: planKeys.search(query, lang),
    queryFn: () => searchPlans(query, lang),
    enabled: query.length > 0,
  });
}

export function usePlanDetail(slug: string) {
  return useQuery<Awaited<ReturnType<typeof fetchPlanDetail>>, PlanStoreError>({
    queryKey: planKeys.plan(slug),
    queryFn: () => fetchPlanDetail(slug),
    enabled: slug.length > 0,
  });
}

export function usePlanList({ enabled = true }: Enabled = {}) {
  const { store, today, account } = useContext(PlanProgressContext);
  const date = today();
  return useQuery<Awaited<ReturnType<PlanProgressStore['list']>>, PlanStoreError>({
    queryKey: planKeys.list(account, date),
    queryFn: () => store.list(date),
    enabled,
  });
}

export function usePlanRun(subscriptionId: string, { enabled = true }: Enabled = {}) {
  const { store, today, account } = useContext(PlanProgressContext);
  const date = today();
  return useQuery<Run, PlanStoreError>({
    queryKey: planKeys.run(account, subscriptionId, date),
    queryFn: () => store.get(subscriptionId, date),
    enabled: enabled && subscriptionId.length > 0,
  });
}

export function usePlanStreak({ enabled = true }: Enabled = {}) {
  const { store, today, account } = useContext(PlanProgressContext);
  const date = today();
  return useQuery<Awaited<ReturnType<PlanProgressStore['streak']>>, PlanStoreError>({
    queryKey: planKeys.streak(account, date),
    queryFn: () => store.streak(date),
    enabled,
  });
}

export function usePlanBadges({ enabled = true }: Enabled = {}) {
  const { store, today, account } = useContext(PlanProgressContext);
  const date = today();
  return useQuery<Awaited<ReturnType<PlanProgressStore['badges']>>, PlanStoreError>({
    queryKey: planKeys.badges(account, date),
    queryFn: () => store.badges(date),
    enabled,
  });
}

export function useStartPlan() {
  const { store, today, account } = useContext(PlanProgressContext);
  const queryClient = useQueryClient();
  return useMutation<Awaited<ReturnType<PlanProgressStore['start']>>, PlanStoreError, string>({
    mutationFn: (slug) => store.start(slug, today()),
    onSuccess: (result) => {
      if (result.kind === 'started') {
        queryClient.setQueryData(
          planKeys.run(account, result.run.subscriptionId, result.run.today),
          result.run
        );
        void syncPlanReminder(result.run).catch(() => {});
      }
      queryClient.invalidateQueries({ queryKey: planKeys.me });
    },
  });
}

function withTick(
  run: Run,
  { dayNumber, position, completed }: SegmentChange,
  plan?: PlanDetail
): Run {
  const required = plan?.days
    .find((d) => d.dayNumber === dayNumber)
    ?.segments.map((s) => s.position);
  return {
    ...run,
    days: run.days.map((day) => {
      if (day.dayNumber !== dayNumber) return day;
      const others = day.ticked.filter((p) => p !== position);
      const ticked = completed ? [...others, position].sort((a, b) => a - b) : others;
      const complete = required
        ? required.every((p) => ticked.includes(p))
        : completed && day.complete;
      return { ...day, ticked, complete };
    }),
  };
}

const TICK_MUTATION = ['reading-plans', 'tick'] as const;

type TickContext = { key: readonly unknown[]; wasTicked: boolean; plan: PlanDetail | undefined };

export function useSetSegment() {
  const { store, today, account } = useContext(PlanProgressContext);
  const queryClient = useQueryClient();
  return useMutation<
    Awaited<ReturnType<PlanProgressStore['setSegment']>>,
    PlanStoreError,
    SegmentChange,
    TickContext
  >({
    mutationKey: TICK_MUTATION,
    mutationFn: (change) => store.setSegment(change, today()),
    onMutate: async (change) => {
      const key = planKeys.run(account, change.subscriptionId, today());
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<Run>(key);
      const plan = previous
        ? queryClient.getQueryData<PlanDetail>(planKeys.plan(previous.slug))
        : undefined;
      const wasTicked = !!previous?.days
        .find((d) => d.dayNumber === change.dayNumber)
        ?.ticked.includes(change.position);
      if (previous) queryClient.setQueryData<Run>(key, withTick(previous, change, plan));
      return { key, wasTicked, plan };
    },
    onError: (_error, change, context) => {
      if (!context) return;
      queryClient.setQueryData<Run>(context.key, (run) =>
        run ? withTick(run, { ...change, completed: context.wasTicked }, context.plan) : run
      );
    },
    onSuccess: (result, change, context) => {
      queryClient.setQueryData<Run>(context.key, (run) =>
        run
          ? {
              ...run,
              days: run.days.map((day) =>
                day.dayNumber === result.dayNumber
                  ? { ...day, ticked: result.ticked, complete: result.dayComplete }
                  : day
              ),
            }
          : run
      );
      void refreshPlansExcept(queryClient, change.subscriptionId);
      if (result.planCompleted) {
        void removePlanReminder(change.subscriptionId).catch(() => {});
      } else if (result.dayCompleted || !change.completed) {
        const run = queryClient.getQueryData<Run>(context.key);
        if (run) void syncPlanReminder(run).catch(() => {});
      }
    },
    onSettled: (_result, _error, _change, context) => {
      if (!context || queryClient.isMutating({ mutationKey: TICK_MUTATION }) > 1) return;
      void queryClient.invalidateQueries({ queryKey: context.key });
    },
  });
}

export function useCatchUp() {
  const { store, today, account } = useContext(PlanProgressContext);
  const queryClient = useQueryClient();
  return useMutation<Run, PlanStoreError, string>({
    mutationFn: (subscriptionId) => store.catchUp(subscriptionId, today()),
    onSuccess: (run) => {
      queryClient.setQueryData(planKeys.run(account, run.subscriptionId, run.today), run);
      queryClient.invalidateQueries({ queryKey: planKeys.me });
      void syncPlanReminder(run).catch(() => {});
    },
  });
}

export function useStopPlan() {
  const { store, today } = useContext(PlanProgressContext);
  const queryClient = useQueryClient();
  return useMutation<void, PlanStoreError, string>({
    mutationFn: (subscriptionId) => store.stop(subscriptionId, today()),
    onSuccess: async (_result, subscriptionId) => {
      await queryClient.cancelQueries({
        queryKey: planKeys.me,
        predicate: (query) => isQueryOfRun(query.queryKey, subscriptionId),
      });
      void removePlanReminder(subscriptionId).catch(() => {});
      void refreshPlansExcept(queryClient, subscriptionId);
    },
  });
}
