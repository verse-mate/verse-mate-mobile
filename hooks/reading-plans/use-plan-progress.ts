import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import {
  createContext,
  createElement,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState } from 'react-native';
import { currentAppLanguage, useAppLanguage } from '@/lib/i18n/app-language';
import {
  refreshPlanReminders,
  removePlanReminder,
  syncPlanReminder,
} from '@/lib/notifications/plan-reminders';
import { isRunGone, type PlanStoreError, toPlanStoreError } from '@/lib/reading-plans/errors';
import {
  apiPlanProgressStore,
  fetchPlanCatalog,
  fetchPlanDetail,
  localToday,
  type PlanProgressStore,
  searchPlans,
} from '@/lib/reading-plans/progress-store';
import { planKeys } from '@/lib/reading-plans/query-keys';
import type { PlanDetail, PlanList, Run, SegmentChange } from '@/lib/reading-plans/types';

export {
  planActionFailureMessage,
  planLoadFailure,
} from '@/lib/reading-plans/errors';

type PlanProgressContextValue = {
  store: PlanProgressStore;
  date: string;
  account: string | null;
  /** Nobody is signed in: `account` is null too while a saved session is still being read */
  signedOut: boolean;
};

const defaultToday = () => localToday();

const DATE_CHECK_MS = 60_000;

const PlanProgressContext = createContext<PlanProgressContextValue>({
  store: apiPlanProgressStore,
  date: defaultToday(),
  account: null,
  signedOut: false,
});

function useCurrentDate(today: () => string): string {
  const [date, setDate] = useState(today);
  useEffect(() => {
    const refresh = () => setDate(today());
    refresh();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    const timer = setInterval(refresh, DATE_CHECK_MS);
    return () => {
      subscription.remove();
      clearInterval(timer);
    };
  }, [today]);
  return date;
}

export function PlanProgressProvider({
  store = apiPlanProgressStore,
  today = defaultToday,
  account = null,
  signedOut = false,
  children,
}: {
  store?: PlanProgressStore;
  today?: () => string;
  account?: string | null;
  signedOut?: boolean;
  children: ReactNode;
}) {
  const date = useCurrentDate(today);
  const value = useMemo(
    () => ({ store, date, account, signedOut }),
    [store, date, account, signedOut]
  );
  return createElement(PlanProgressContext.Provider, { value }, children);
}

export const usePlanToday = () => useContext(PlanProgressContext).date;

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

export const SIGN_IN_ROUTE = '/plans?tab=my';
export const NO_LONGER_FOLLOWED_ROUTE = '/plans?notice=no-longer-followed';

function useRunOwner(subscriptionId: string): string | null {
  const { account } = useContext(PlanProgressContext);
  const openedFor = useRef({ subscriptionId, account });
  if (openedFor.current.subscriptionId !== subscriptionId || openedFor.current.account === null) {
    openedFor.current = { subscriptionId, account };
  }
  return openedFor.current.account;
}

function useAccountSwitched(subscriptionId: string): boolean {
  const { account } = useContext(PlanProgressContext);
  const owner = useRunOwner(subscriptionId);
  return owner !== null && account !== null && account !== owner;
}

/** A run opened by a link while nobody is signed in: a retry never works */
function useNeedsSignIn(subscriptionId: string, error: unknown): boolean {
  const { signedOut } = useContext(PlanProgressContext);
  const nobody = useRunOwner(subscriptionId) === null && signedOut;
  return nobody && !!error && toPlanStoreError(error).code === 'unauthorized';
}

/** Whether the server refused the run to this reader, which a failed connection does not say */
export function useRunRefused(subscriptionId: string, error: unknown): boolean {
  const needsSignIn = useNeedsSignIn(subscriptionId, error);
  return needsSignIn || isRunGone(error);
}

export function useLeaveGoneRun(subscriptionId: string, error: unknown): boolean {
  const queryClient = useQueryClient();
  const switched = useAccountSwitched(subscriptionId);
  const gone = !switched && isRunGone(error);
  const needsSignIn = useNeedsSignIn(subscriptionId, error);
  useEffect(() => {
    if (needsSignIn) router.dismissTo(SIGN_IN_ROUTE);
  }, [needsSignIn]);
  useEffect(() => {
    if (!gone) return;
    void removePlanReminder(subscriptionId).catch(() => {});
    void refreshPlansExcept(queryClient, subscriptionId);
    router.dismissTo(NO_LONGER_FOLLOWED_ROUTE);
  }, [gone, queryClient, subscriptionId]);
  useFocusEffect(
    useCallback(() => {
      if (switched) router.dismissTo('/plans');
    }, [switched])
  );
  return gone || switched || needsSignIn;
}

const PLAN_NETWORK = { networkMode: 'always' } as const;

export function usePlanCatalog() {
  const lang = useAppLanguage();
  return useQuery<Awaited<ReturnType<typeof fetchPlanCatalog>>, PlanStoreError>({
    ...PLAN_NETWORK,
    queryKey: planKeys.catalog(lang),
    queryFn: () => fetchPlanCatalog(lang),
    enabled: !!lang,
  });
}

export function usePlanSearch(q: string) {
  const lang = useAppLanguage();
  const query = q.trim();
  return useQuery<Awaited<ReturnType<typeof searchPlans>>, PlanStoreError>({
    ...PLAN_NETWORK,
    queryKey: planKeys.search(query, lang),
    queryFn: () => searchPlans(query, lang),
    enabled: !!lang && query.length > 0,
  });
}

export function usePlanDetail(slug: string) {
  const lang = useAppLanguage();
  return useQuery<Awaited<ReturnType<typeof fetchPlanDetail>>, PlanStoreError>({
    ...PLAN_NETWORK,
    queryKey: planKeys.plan(slug, lang),
    queryFn: () => fetchPlanDetail(slug, lang),
    enabled: !!lang && slug.length > 0,
  });
}

export function usePlanList({ enabled = true }: Enabled = {}) {
  const { store, date, account } = useContext(PlanProgressContext);
  const lang = useAppLanguage();
  return useQuery<Awaited<ReturnType<PlanProgressStore['list']>>, PlanStoreError>({
    ...PLAN_NETWORK,
    queryKey: planKeys.list(account, date, lang),
    queryFn: () => store.list(date, lang),
    enabled: enabled && !!lang,
  });
}

/** Also true when the list could not be loaded in a newly chosen language but was in another */
export function useFollowsAPlan({ enabled = true }: Enabled = {}): boolean {
  const { date, account } = useContext(PlanProgressContext);
  const queryClient = useQueryClient();
  const { data } = usePlanList({ enabled });
  if (!enabled) return false;
  if (data) return data.active.length > 0;
  return queryClient
    .getQueriesData<PlanList>({ queryKey: planKeys.lists(account, date) })
    .some(([, list]) => !!list && list.active.length > 0);
}

export function usePlanRun(subscriptionId: string, { enabled = true }: Enabled = {}) {
  const { store, date, account } = useContext(PlanProgressContext);
  const lang = useAppLanguage();
  const switched = useAccountSwitched(subscriptionId);
  return useQuery<Run, PlanStoreError>({
    ...PLAN_NETWORK,
    queryKey: planKeys.run(account, subscriptionId, date, lang),
    queryFn: () => store.get(subscriptionId, date, lang),
    enabled: enabled && !!lang && !switched && subscriptionId.length > 0,
  });
}

export function usePlanStreak({ enabled = true }: Enabled = {}) {
  const { store, date, account } = useContext(PlanProgressContext);
  return useQuery<Awaited<ReturnType<PlanProgressStore['streak']>>, PlanStoreError>({
    ...PLAN_NETWORK,
    queryKey: planKeys.streak(account, date),
    queryFn: () => store.streak(date),
    enabled,
  });
}

export function usePlanBadges({ enabled = true }: Enabled = {}) {
  const { store, date, account } = useContext(PlanProgressContext);
  return useQuery<Awaited<ReturnType<PlanProgressStore['badges']>>, PlanStoreError>({
    ...PLAN_NETWORK,
    queryKey: planKeys.badges(account, date),
    queryFn: () => store.badges(date),
    enabled,
  });
}

/** The language of the request: a pending mutation runs its callbacks from the latest render */
type AskedIn = { lang: string | undefined };

/** An answer asked for before the language changed must not name the reminders in the old one again */
function remind(run: Run, lang: string | undefined) {
  const sync = lang === currentAppLanguage() ? syncPlanReminder(run) : refreshPlanReminders();
  void sync.catch(() => {});
}

export function useStartPlan() {
  const { store, date, account } = useContext(PlanProgressContext);
  const lang = useAppLanguage();
  const queryClient = useQueryClient();
  return useMutation<
    Awaited<ReturnType<PlanProgressStore['start']>>,
    PlanStoreError,
    string,
    AskedIn
  >({
    ...PLAN_NETWORK,
    onMutate: () => ({ lang }),
    mutationFn: (slug) => store.start(slug, date, lang),
    onSuccess: (result, _slug, asked) => {
      if (result.kind === 'started') {
        queryClient.setQueryData(
          planKeys.run(account, result.run.subscriptionId, result.run.today, asked.lang),
          result.run
        );
        remind(result.run, asked.lang);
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

type TickContext = AskedIn & {
  key: readonly unknown[];
  wasTicked: boolean;
  plan: PlanDetail | undefined;
};

export function useSetSegment() {
  const { store, date, account } = useContext(PlanProgressContext);
  const lang = useAppLanguage();
  const queryClient = useQueryClient();
  return useMutation<
    Awaited<ReturnType<PlanProgressStore['setSegment']>>,
    PlanStoreError,
    SegmentChange,
    TickContext
  >({
    ...PLAN_NETWORK,
    mutationKey: TICK_MUTATION,
    mutationFn: (change) => store.setSegment(change, date),
    onMutate: async (change) => {
      const key = planKeys.run(account, change.subscriptionId, date, lang);
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<Run>(key);
      const plan = previous
        ? queryClient.getQueryData<PlanDetail>(planKeys.plan(previous.slug, lang))
        : undefined;
      const wasTicked = !!previous?.days
        .find((d) => d.dayNumber === change.dayNumber)
        ?.ticked.includes(change.position);
      if (previous) queryClient.setQueryData<Run>(key, withTick(previous, change, plan));
      return { lang, key, wasTicked, plan };
    },
    onError: (_error, change, context) => {
      if (!context) return;
      queryClient.setQueryData<Run>(context.key, (run) =>
        run ? withTick(run, { ...change, completed: context.wasTicked }, context.plan) : run
      );
    },
    onSuccess: async (result, change, context) => {
      const everyLanguage = {
        queryKey: planKeys.me,
        predicate: (query: { queryKey: readonly unknown[] }) =>
          isQueryOfRun(query.queryKey, change.subscriptionId),
      };
      await queryClient.cancelQueries(everyLanguage);
      queryClient.setQueriesData<Run>(
        everyLanguage,
        (run) =>
          run && {
            ...run,
            days: run.days.map((day) =>
              day.dayNumber === result.dayNumber
                ? { ...day, ticked: result.ticked, complete: result.dayComplete }
                : day
            ),
          }
      );
      void refreshPlansExcept(queryClient, change.subscriptionId);
      if (result.planCompleted) {
        void removePlanReminder(change.subscriptionId).catch(() => {});
      } else if (result.dayCompleted || !change.completed) {
        const run = queryClient.getQueryData<Run>(context.key);
        if (run) remind(run, context.lang);
      }
    },
    onSettled: (_result, _error, change) => {
      const moreTicks = queryClient.isMutating({ mutationKey: TICK_MUTATION }) > 1;
      void queryClient.invalidateQueries({
        queryKey: planKeys.me,
        predicate: (query) =>
          isQueryOfRun(query.queryKey, change.subscriptionId) &&
          (!moreTicks || query.state.data === undefined),
      });
    },
  });
}

export function useCatchUp() {
  const { store, date, account } = useContext(PlanProgressContext);
  const lang = useAppLanguage();
  const queryClient = useQueryClient();
  return useMutation<Run, PlanStoreError, string, AskedIn>({
    ...PLAN_NETWORK,
    onMutate: () => ({ lang }),
    mutationFn: (subscriptionId) => store.catchUp(subscriptionId, date, lang),
    onSuccess: async (run, _subscriptionId, asked) => {
      await queryClient.cancelQueries({ queryKey: planKeys.me });
      queryClient.setQueryData(
        planKeys.run(account, run.subscriptionId, run.today, asked.lang),
        run
      );
      queryClient.invalidateQueries({ queryKey: planKeys.me });
      remind(run, asked.lang);
    },
  });
}

export function useStopPlan() {
  const { store, date } = useContext(PlanProgressContext);
  const queryClient = useQueryClient();
  return useMutation<void, PlanStoreError, string>({
    ...PLAN_NETWORK,
    mutationFn: (subscriptionId) => store.stop(subscriptionId, date),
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
