/**
 * One person in front of an invitation: what they see depends on whether they already read the
 * plan, and a person who signs in to join is in it without asking again.
 */

import { router, useFocusEffect, useIsFocused } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import { badgesParam } from '@/components/reading-plans/plan-flow';
import { useAuth } from '@/contexts/AuthContext';
import { usePlanList } from '@/hooks/reading-plans/use-plan-progress';
import { trackPlanInvitationOpened } from '@/lib/analytics/plan-group-events';
import { invitationPath } from '@/lib/plan-groups/invitation-link';
import { openedForTheFirstTime } from '@/lib/plan-groups/opened-invitations';
import { type PlanStoreError, planLoadFailure } from '@/lib/reading-plans/errors';
import { dropHeld, holdJoin, takeJoin } from '@/lib/reading-plans/pending-start';
import { useInvitation, useJoinPlanGroup } from './use-plan-group';

export type Standing = 'open' | 'already-reading' | 'in-another' | 'full';

export function useJoining(code: string, onFailed: (error: PlanStoreError) => void) {
  const here = useIsFocused();
  const { isAuthenticated, isLoading } = useAuth();
  const invitation = useInvitation(code);
  const list = usePlanList({ enabled: isAuthenticated, staleTime: 0 });
  const joining = useJoinPlanGroup();
  const signedIn = isAuthenticated && list.error?.code !== 'unauthorized';

  const slug = invitation.data?.slug;
  useEffect(() => {
    if (!slug) return;
    void openedForTheFirstTime(code).then((first) => {
      if (first) trackPlanInvitationOpened({ slug, where: 'app' });
    });
  }, [code, slug]);
  const running = signedIn ? list.data?.active.find((run) => run.slug === slug) : undefined;
  const refusal = joining.error?.code;
  /** Their plan is shared, with these people or with others: the server says which */
  const inAGroup = !!running?.groupId && refusal !== 'not_a_member';
  const inAnother = inAGroup && refusal === 'in_another_group';

  let standing: Standing = 'open';
  if (inAnother) standing = 'in-another';
  else if (invitation.data?.full || refusal === 'group_full') standing = 'full';
  else if (running) standing = 'already-reading';

  const enter = (how: { onlyIfMember?: boolean; onError?: (error: PlanStoreError) => void } = {}) =>
    joining.mutate(
      { code, alreadyReading: !!running, onlyIfMember: how.onlyIfMember },
      {
        onSuccess: ({ run, badgesEarned }) => {
          const earned = badgesParam(badgesEarned);
          router.replace({
            pathname: '/plans/run/[subscriptionId]',
            params: { subscriptionId: run.subscriptionId, ...(earned ? { earned } : {}) },
          });
        },
        onError: how.onError,
      }
    );
  const openIfMember = () => enter({ onlyIfMember: true });

  const tapped = useRef(false);
  const join = () => {
    if (joining.isPending) return;
    tapped.current = true;
    if (!signedIn) {
      holdJoin(code);
      router.push({ pathname: '/auth/login', params: { returnTo: invitationPath(code) } });
      return;
    }
    enter({ onError: onFailed });
  };

  const latest = useRef({ join, openIfMember, standing });
  latest.current = { join, openIfMember, standing };

  const asksTheServer = here && inAGroup && joining.isIdle;
  useEffect(() => {
    if (asksTheServer) latest.current.openIfMember();
  }, [asksTheServer]);

  const upToDate = list.isSuccess && !list.isFetching;
  const known = here && signedIn && !!invitation.data && upToDate;
  useEffect(() => {
    if (known && takeJoin(code) && latest.current.standing === 'open') latest.current.join();
  }, [known, code]);

  useFocusEffect(
    useCallback(() => {
      if (!signedIn) dropHeld();
    }, [signedIn])
  );
  useEffect(() => dropHeld, []);

  const gone = [invitation.error?.code, refusal].includes('invite_unavailable');
  const wasNotTold = inAGroup && joining.isError && !inAnother && standing !== 'full';
  const failures = [
    invitation.data ? null : invitation.error,
    signedIn && !list.data ? list.error : null,
    wasNotTold ? joining.error : null,
  ].filter((error) => error !== null);
  return {
    invitation: invitation.data,
    standing,
    signedOut: !signedIn,
    running,
    gone,
    failed: !gone && failures.length > 0,
    wrongDate: failures.some((error) => planLoadFailure(error) === 'wrong-date'),
    loading:
      isLoading ||
      invitation.isPending ||
      (signedIn && list.isPending) ||
      (inAGroup && !joining.isError),
    busy: joining.isPending,
    /** The answer to a tap on Join was something else to read */
    answered: tapped.current && joining.isError,
    join,
    retry: () => {
      if (invitation.isError) void invitation.refetch();
      if (list.isError) void list.refetch();
      if (wasNotTold) openIfMember();
    },
  };
}
