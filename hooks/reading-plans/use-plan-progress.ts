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
import type { Run, SegmentChange } from '@/lib/reading-plans/types';

export {
  planActionFailureMessage,
  planLoadFailure,
} from '@/lib/reading-plans/errors';

type PlanProgressContextValue = { store: PlanProgressStore; today: () => string };

const PlanProgressContext = createContext<PlanProgressContextValue>({
  store: apiPlanProgressStore,
  today: () => localToday(),
});

export function PlanProgressProvider({
  store = apiPlanProgressStore,
  today = () => localToday(),
  children,
}: {
  store?: PlanProgressStore;
  today?: () => string;
  children: ReactNode;
}) {
  const value = useMemo(() => ({ store, today }), [store, today]);
  return createElement(PlanProgressContext.Provider, { value }, children);
}

const ROOT = 'reading-plans';

export const planKeys = {
  all: [ROOT] as const,
  catalog: (lang?: string) => [ROOT, 'catalog', lang ?? null] as const,
  search: (q: string, lang?: string) => [ROOT, 'search', q, lang ?? null] as const,
  plan: (slug: string) => [ROOT, 'plan', slug] as const,
  me: [ROOT, 'me'] as const,
  list: (today: string) => [ROOT, 'me', 'list', today] as const,
  run: (subscriptionId: string, today: string) =>
    [ROOT, 'me', 'run', subscriptionId, today] as const,
  streak: (today: string) => [ROOT, 'me', 'streak', today] as const,
  badges: (today: string) => [ROOT, 'me', 'badges', today] as const,
};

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
  const { store, today } = useContext(PlanProgressContext);
  const date = today();
  return useQuery<Awaited<ReturnType<PlanProgressStore['list']>>, PlanStoreError>({
    queryKey: planKeys.list(date),
    queryFn: () => store.list(date),
    enabled,
  });
}

export function usePlanRun(subscriptionId: string, { enabled = true }: Enabled = {}) {
  const { store, today } = useContext(PlanProgressContext);
  const date = today();
  return useQuery<Run, PlanStoreError>({
    queryKey: planKeys.run(subscriptionId, date),
    queryFn: () => store.get(subscriptionId, date),
    enabled: enabled && subscriptionId.length > 0,
  });
}

export function usePlanStreak({ enabled = true }: Enabled = {}) {
  const { store, today } = useContext(PlanProgressContext);
  const date = today();
  return useQuery<Awaited<ReturnType<PlanProgressStore['streak']>>, PlanStoreError>({
    queryKey: planKeys.streak(date),
    queryFn: () => store.streak(date),
    enabled,
  });
}

export function usePlanBadges({ enabled = true }: Enabled = {}) {
  const { store, today } = useContext(PlanProgressContext);
  const date = today();
  return useQuery<Awaited<ReturnType<PlanProgressStore['badges']>>, PlanStoreError>({
    queryKey: planKeys.badges(date),
    queryFn: () => store.badges(date),
    enabled,
  });
}

export function useStartPlan() {
  const { store, today } = useContext(PlanProgressContext);
  const queryClient = useQueryClient();
  return useMutation<Awaited<ReturnType<PlanProgressStore['start']>>, PlanStoreError, string>({
    mutationFn: (slug) => store.start(slug, today()),
    onSuccess: (result) => {
      if (result.kind === 'started') {
        queryClient.setQueryData(
          planKeys.run(result.run.subscriptionId, result.run.today),
          result.run
        );
        void syncPlanReminder(result.run).catch(() => {});
      }
      queryClient.invalidateQueries({ queryKey: planKeys.me });
    },
  });
}

function withTick(run: Run, { dayNumber, position, completed }: SegmentChange): Run {
  return {
    ...run,
    days: run.days.map((day) => {
      if (day.dayNumber !== dayNumber) return day;
      const others = day.ticked.filter((p) => p !== position);
      const ticked = completed ? [...others, position].sort((a, b) => a - b) : others;
      return { ...day, ticked };
    }),
  };
}

export function useSetSegment() {
  const { store, today } = useContext(PlanProgressContext);
  const queryClient = useQueryClient();
  return useMutation<
    Awaited<ReturnType<PlanProgressStore['setSegment']>>,
    PlanStoreError,
    SegmentChange,
    { key: readonly unknown[]; previous: Run | undefined }
  >({
    mutationFn: (change) => store.setSegment(change, today()),
    onMutate: async (change) => {
      const key = planKeys.run(change.subscriptionId, today());
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<Run>(key);
      if (previous) queryClient.setQueryData<Run>(key, withTick(previous, change));
      return { key, previous };
    },
    onError: (_error, _change, context) => {
      if (context?.previous) queryClient.setQueryData(context.key, context.previous);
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
      if (result.dayCompleted || result.planCompleted || !change.completed) {
        queryClient.invalidateQueries({ queryKey: planKeys.me });
      }
      if (result.planCompleted) {
        void removePlanReminder(change.subscriptionId).catch(() => {});
      } else if (result.dayCompleted || !change.completed) {
        const run = queryClient.getQueryData<Run>(context.key);
        if (run) void syncPlanReminder(run).catch(() => {});
      }
    },
  });
}

export function useCatchUp() {
  const { store, today } = useContext(PlanProgressContext);
  const queryClient = useQueryClient();
  return useMutation<Run, PlanStoreError, string>({
    mutationFn: (subscriptionId) => store.catchUp(subscriptionId, today()),
    onSuccess: (run) => {
      queryClient.setQueryData(planKeys.run(run.subscriptionId, run.today), run);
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
