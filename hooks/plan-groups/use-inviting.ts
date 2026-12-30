/**
 * Inviting people to a plan the reader follows. The first time it opens the plan to friends, and
 * then, as every time after, the invitation. Only the host has one to send, while there is room
 * and until the plan's last date.
 */

import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import type { PlanGroup } from '@/lib/plan-groups/group';
import type { PlanStoreError } from '@/lib/reading-plans/errors';
import type { Run } from '@/lib/reading-plans/types';
import { useCanShare } from './use-can-share';
import { useSharePlan } from './use-plan-group';
import { useSendInvitation } from './use-send-invitation';

export function useInviting({
  run,
  group,
  atOnce,
  onFailed,
}: {
  run: Run | undefined;
  group: PlanGroup | undefined;
  /** The reader came from starting the plan with friends: the invitation is what is next */
  atOnce: boolean;
  onFailed: (error: PlanStoreError) => void;
}) {
  const canShare = useCanShare();
  const sharePlan = useSharePlan();
  const { send, copy } = useSendInvitation();
  const [sending, setSending] = useState(false);

  const sendTo = async (shared: PlanGroup) => {
    if (!run || !shared.inviteCode) return;
    setSending(true);
    await send({ ...run, startDate: shared.startDate }, shared.inviteCode);
    setSending(false);
  };

  const openToFriends = async () => {
    if (!run) return;
    try {
      return (await sharePlan.mutateAsync(run.subscriptionId)).group;
    } catch (error) {
      onFailed(error as PlanStoreError);
    }
  };

  /** Ends when the invitation is out of the way */
  const invite = async () => {
    if (sending || sharePlan.isPending) return;
    const shared = group ?? (await openToFriends());
    if (shared) await sendTo(shared);
  };

  const inviteRef = useRef(invite);
  inviteRef.current = invite;
  const ready = atOnce && !!group;
  useEffect(() => {
    if (!ready) return;
    void inviteRef.current();
    router.setParams({ invite: undefined });
  }, [ready]);

  const open = run?.status === 'active' && run.today <= run.endDate;
  const possible = open && (run.groupId ? !!group?.inviteCode : canShare);
  return {
    invite: possible ? invite : undefined,
    copy: () => {
      if (run && group?.inviteCode)
        void copy({ ...run, startDate: group.startDate }, group.inviteCode);
    },
    /** The badge a new plan earns waits until the invitation is out of the way */
    busy: atOnce || sending,
  };
}
