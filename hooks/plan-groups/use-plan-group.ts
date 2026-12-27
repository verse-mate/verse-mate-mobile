/** The people a plan is read with, and what the reader does to have them */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect } from 'react';
import { PLAN_NETWORK, useKeepRun, usePlanReader } from '@/hooks/reading-plans/use-plan-progress';
import { useComingBack } from '@/hooks/use-coming-back';
import {
  trackPlanGroupJoined,
  trackPlanGroupLeft,
  trackPlanGroupStarted,
} from '@/lib/analytics/plan-group-events';
import { trackReadingPlanStarted } from '@/lib/analytics/reading-plan-events';
import type { PlanGroup } from '@/lib/plan-groups/group';
import type { Invitation } from '@/lib/plan-groups/invitation';
import {
  closeRemoval,
  fetchInvitation,
  fetchPlanGroup,
  type Joined,
  joinPlanGroup,
  leavePlanGroup,
  removeMember,
  replaceInvitation,
  type SharedStart,
  sharePlan,
  startWithFriends,
} from '@/lib/plan-groups/store';
import type { PlanStoreError } from '@/lib/reading-plans/errors';
import { planKeys } from '@/lib/reading-plans/query-keys';
import type { Run } from '@/lib/reading-plans/types';

const ASK_EVERY_MS = 60_000;

/**
 * Asked again when the reader comes back, and every minute while they stay: the others read, join
 * and leave on their own, and comments can be turned off for everyone.
 */
export function usePlanGroup(groupId: string | null) {
  const { date, account } = usePlanReader();
  const queryClient = useQueryClient();
  const query = useQuery<PlanGroup, PlanStoreError>({
    ...PLAN_NETWORK,
    queryKey: planKeys.group(account, groupId ?? '', date),
    queryFn: () => fetchPlanGroup(groupId ?? '', date),
    enabled: groupId !== null,
    staleTime: 0,
    refetchInterval: ASK_EVERY_MS,
  });
  const { refetch } = query;
  useComingBack(() => {
    if (groupId) void refetch({ cancelRefetch: false });
  });
  const noLongerIn = query.error?.code === 'run_not_found';
  useEffect(() => {
    if (noLongerIn) void queryClient.invalidateQueries({ queryKey: planKeys.me });
  }, [noLongerIn, queryClient]);
  return query;
}

function useKeepGroup() {
  const { date, account } = usePlanReader();
  const queryClient = useQueryClient();
  return useCallback(
    (group: PlanGroup) => queryClient.setQueryData(planKeys.group(account, group.id, date), group),
    [queryClient, account, date]
  );
}

export function useStartWithFriends() {
  const { date } = usePlanReader();
  const queryClient = useQueryClient();
  const keepGroup = useKeepGroup();
  const keepRun = useKeepRun();
  return useMutation<SharedStart, PlanStoreError, { slug: string; startDate: string }>({
    ...PLAN_NETWORK,
    mutationFn: ({ slug, startDate }) => startWithFriends(slug, startDate, date),
    onSuccess: (result) => {
      if (result.kind === 'started') {
        trackPlanGroupStarted({ slug: result.group.slug, from: 'new_plan' });
        keepGroup(result.group);
        keepRun(result.run);
      } else {
        void queryClient.invalidateQueries({ queryKey: planKeys.me });
      }
    },
  });
}

/** What the link shows, to anyone who has it */
export function useInvitation(code: string | undefined) {
  return useQuery<Invitation, PlanStoreError>({
    ...PLAN_NETWORK,
    queryKey: planKeys.invitation(code ?? ''),
    queryFn: () => fetchInvitation(code ?? ''),
    enabled: !!code,
    staleTime: 0,
  });
}

export function useJoinPlanGroup() {
  const { date } = usePlanReader();
  const queryClient = useQueryClient();
  const keepGroup = useKeepGroup();
  const keepRun = useKeepRun();
  return useMutation<Joined, PlanStoreError, { code: string; alreadyReading: boolean }>({
    ...PLAN_NETWORK,
    mutationFn: ({ code }) => joinPlanGroup(code, date),
    onSuccess: ({ group, run, joined, newAccount }, { alreadyReading }) => {
      if (joined) {
        const { slug, durationDays: duration } = run;
        if (!alreadyReading) trackReadingPlanStarted({ slug, duration });
        trackPlanGroupJoined({ slug, new_account: newAccount });
      }
      keepGroup(group);
      keepRun(run);
    },
    onError: ({ code }) => {
      if (code === 'in_another_group')
        void queryClient.invalidateQueries({ queryKey: planKeys.me });
    },
  });
}

/** Changes what is known of a run at once, and then asks the server for the rest */
function useChangeRun() {
  const { date, account } = usePlanReader();
  const queryClient = useQueryClient();
  return useCallback(
    (subscriptionId: string, change: Partial<Run>) => {
      queryClient.setQueryData<Run>(
        planKeys.run(account, subscriptionId, date),
        (run) => run && { ...run, ...change }
      );
      void queryClient.invalidateQueries({ queryKey: planKeys.me });
    },
    [queryClient, account, date]
  );
}

export function useSharePlan() {
  const { date } = usePlanReader();
  const keepGroup = useKeepGroup();
  const changeRun = useChangeRun();
  return useMutation<PlanGroup, PlanStoreError, string>({
    ...PLAN_NETWORK,
    mutationFn: (subscriptionId) => sharePlan(subscriptionId, date),
    onSuccess: (group, subscriptionId) => {
      trackPlanGroupStarted({ slug: group.slug, from: 'running_plan' });
      keepGroup(group);
      changeRun(subscriptionId, { groupId: group.id });
    },
  });
}

type Goodbye = { groupId: string; subscriptionId: string; deleteComments: boolean };

export function useLeavePlanGroup() {
  const changeRun = useChangeRun();
  return useMutation<void, PlanStoreError, Goodbye & { slug: string }>({
    ...PLAN_NETWORK,
    mutationFn: ({ groupId, deleteComments }) => leavePlanGroup(groupId, deleteComments),
    onSuccess: (_left, { subscriptionId, slug }) => {
      trackPlanGroupLeft({ slug, how: 'left' });
      changeRun(subscriptionId, { groupId: null });
    },
  });
}

export function useCloseRemoval() {
  const changeRun = useChangeRun();
  return useMutation<void, PlanStoreError, Goodbye>({
    ...PLAN_NETWORK,
    mutationFn: ({ groupId, deleteComments }) => closeRemoval(groupId, deleteComments),
    onSuccess: (_told, { subscriptionId }) => changeRun(subscriptionId, { removedFrom: null }),
  });
}

export function useRemoveMember() {
  const { date } = usePlanReader();
  const keepGroup = useKeepGroup();
  return useMutation<PlanGroup, PlanStoreError, { groupId: string; personId: string }>({
    ...PLAN_NETWORK,
    mutationFn: ({ groupId, personId }) => removeMember(groupId, personId, date),
    onSuccess: keepGroup,
  });
}

export function useReplaceInvitation() {
  const { date } = usePlanReader();
  const keepGroup = useKeepGroup();
  return useMutation<PlanGroup, PlanStoreError, string>({
    ...PLAN_NETWORK,
    mutationFn: (groupId) => replaceInvitation(groupId, date),
    onSuccess: keepGroup,
  });
}
