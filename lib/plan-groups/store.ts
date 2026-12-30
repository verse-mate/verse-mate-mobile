/** What the app asks the server about plans read together */

import {
  type PlanStoreError,
  startMayHaveHappened,
  toPlanStoreError,
} from '@/lib/reading-plans/errors';
import {
  alreadyRunning,
  call,
  toBadgesEarned,
  toRun,
} from '@/lib/reading-plans/progress-store';
import type { BadgeEarned, Run, StartResult } from '@/lib/reading-plans/types';
import {
  deletePlanGroupsByGroupIdMembersByUserId,
  getPlanGroupsByGroupId,
  getPlanGroupsInvitationsByCode,
  postPlanGroups,
  postPlanGroupsByGroupIdInvitation,
  postPlanGroupsByGroupIdLeave,
  postPlanGroupsInvitationsByCodeJoin,
  postPlanGroupsRemovalsByGroupId,
  postPlanGroupsRunsBySubscriptionId,
} from '@/src/api/generated/sdk.gen';
import { type PlanGroup, toPlanGroup } from './group';
import { type Invitation, toInvitation } from './invitation';

export type SharedStart =
  | (Extract<StartResult, { kind: 'started' }> & { group: PlanGroup })
  | Extract<StartResult, { kind: 'already-active' }>;

const detail = ({ details }: PlanStoreError, name: string) =>
  typeof details[name] === 'string' ? details[name] : null;

export async function fetchPlanGroup(groupId: string, today: string): Promise<PlanGroup> {
  return toPlanGroup(
    await call(() => getPlanGroupsByGroupId({ path: { groupId }, query: { today } }))
  );
}

export async function startWithFriends(
  slug: string,
  startDate: string,
  today: string
): Promise<SharedStart> {
  try {
    const answer = await call(() =>
      postPlanGroups({ body: { slug, start_date: startDate, today } })
    );
    return {
      kind: 'started',
      group: toPlanGroup(answer.group),
      run: toRun(answer.run),
      badgesEarned: toBadgesEarned(answer.badges_earned),
    };
  } catch (error) {
    const failure = toPlanStoreError(error);
    const open = detail(failure, 'subscription_id');
    if (failure.code === 'plan_already_active' && open) {
      return { kind: 'already-active', subscriptionId: open };
    }
    const running = startMayHaveHappened(failure) ? await alreadyRunning(slug, today) : undefined;
    if (running) return running;
    throw failure;
  }
}

export async function fetchInvitation(code: string): Promise<Invitation> {
  return toInvitation(await call(() => getPlanGroupsInvitationsByCode({ path: { code } })));
}

export type Joined = {
  group: PlanGroup;
  run: Run;
  badgesEarned: BadgeEarned[];
  /** False for a person who was already in it */
  joined: boolean;
  newAccount: boolean;
};

/** `onlyIfMember` asks whether the reader is in it already, and never puts them in */
export async function joinPlanGroup(
  code: string,
  today: string,
  { onlyIfMember }: { onlyIfMember?: boolean } = {}
): Promise<Joined> {
  const answer = await call(() =>
    postPlanGroupsInvitationsByCodeJoin({
      path: { code },
      body: { today, ...(onlyIfMember ? { only_if_member: true } : {}) },
    })
  );
  return {
    group: toPlanGroup(answer.group),
    run: toRun(answer.run),
    badgesEarned: toBadgesEarned(answer.badges_earned),
    joined: answer.joined,
    newAccount: answer.new_account,
  };
}

/** `already` is for a plan that was shared before, on another phone */
export type Shared = { group: PlanGroup; already: boolean };

/** Opens a plan the reader already follows to friends, or answers with the people it has */
export async function sharePlan(subscriptionId: string, today: string): Promise<Shared> {
  try {
    const group = await call(() =>
      postPlanGroupsRunsBySubscriptionId({ path: { subscriptionId }, body: { today } })
    );
    return { group: toPlanGroup(group), already: false };
  } catch (error) {
    const failure = toPlanStoreError(error);
    const groupId = detail(failure, 'group_id');
    if (failure.code === 'already_shared' && groupId)
      return { group: await fetchPlanGroup(groupId, today), already: true };
    throw failure;
  }
}

const alreadySo = (error: unknown) => toPlanStoreError(error).code === 'run_not_found';

/** A reader who is no longer in it, because of another phone or of the host, has left already */
export async function leavePlanGroup(groupId: string, deleteComments: boolean): Promise<void> {
  try {
    await call(() =>
      postPlanGroupsByGroupIdLeave({
        path: { groupId },
        body: { delete_comments: deleteComments },
      })
    );
  } catch (error) {
    if (!alreadySo(error)) throw error;
  }
}

/** Answers with the people who are left, also when that person had left a moment before */
export async function removeMember(
  groupId: string,
  userId: string,
  today: string
): Promise<PlanGroup> {
  try {
    return toPlanGroup(
      await call(() =>
        deletePlanGroupsByGroupIdMembersByUserId({ path: { groupId, userId }, query: { today } })
      )
    );
  } catch (error) {
    if (alreadySo(error)) return fetchPlanGroup(groupId, today);
    throw error;
  }
}

export async function replaceInvitation(groupId: string, today: string): Promise<PlanGroup> {
  return toPlanGroup(
    await call(() => postPlanGroupsByGroupIdInvitation({ path: { groupId }, body: { today } }))
  );
}

/** The reader knows the host took them out, and has decided about their comments */
export async function closeRemoval(groupId: string, deleteComments: boolean): Promise<void> {
  try {
    await call(() =>
      postPlanGroupsRemovalsByGroupId({
        path: { groupId },
        body: { delete_comments: deleteComments },
      })
    );
  } catch (error) {
    if (!alreadySo(error)) throw error;
  }
}
