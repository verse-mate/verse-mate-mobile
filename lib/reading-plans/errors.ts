import { isNoConnection } from '@/lib/api/no-connection';

export type PlanErrorCode =
  | 'date_out_of_range'
  | 'plan_already_active'
  | 'run_completed'
  | 'nothing_missed'
  | 'run_stopped'
  | 'run_not_found'
  | 'segment_not_in_plan'
  | 'unauthorized'
  | 'feature_disabled'
  | 'too_many_requests'
  | 'already_shared'
  | 'plan_over'
  | 'invite_unavailable'
  | 'group_full'
  | 'in_another_group'
  | 'not_a_member'
  | 'shared_dates'
  | 'network'
  | 'unknown';

const SERVER_CODES: Record<string, PlanErrorCode> = {
  DATE_OUT_OF_RANGE: 'date_out_of_range',
  PLAN_ALREADY_ACTIVE: 'plan_already_active',
  RUN_COMPLETED: 'run_completed',
  NOTHING_MISSED: 'nothing_missed',
  RUN_STOPPED: 'run_stopped',
  SEGMENT_NOT_IN_PLAN: 'segment_not_in_plan',
  NOT_FOUND: 'run_not_found',
  UNAUTHORIZED: 'unauthorized',
  FEATURE_DISABLED: 'feature_disabled',
  TOO_MANY_REQUESTS: 'too_many_requests',
  ALREADY_SHARED: 'already_shared',
  PLAN_OVER: 'plan_over',
  INVITE_UNAVAILABLE: 'invite_unavailable',
  GROUP_FULL: 'group_full',
  IN_ANOTHER_GROUP: 'in_another_group',
  NOT_A_MEMBER: 'not_a_member',
  SHARED_DATES: 'shared_dates',
};

/** What a shared plan answers in normal use. The screens say each of them, so none is a failure */
const ANSWERS: PlanErrorCode[] = [
  'already_shared',
  'plan_over',
  'invite_unavailable',
  'group_full',
  'in_another_group',
  'not_a_member',
  'shared_dates',
];

const UNAUTHORIZED_STATUS = 401;

export class PlanStoreError extends Error {
  constructor(
    readonly code: PlanErrorCode,
    message: string,
    readonly details: Record<string, unknown> = {}
  ) {
    super(message);
    this.name = 'PlanStoreError';
  }
}

export const isAnswer = (error: unknown) =>
  error instanceof PlanStoreError && ANSWERS.includes(error.code);

function messageOf(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error) return String(error.message);
  return error instanceof Error ? error.message : String(error);
}

export function toPlanStoreError(error: unknown, status?: number): PlanStoreError {
  if (error instanceof PlanStoreError) return error;
  if (isNoConnection(error)) return new PlanStoreError('network', messageOf(error));
  if (status === UNAUTHORIZED_STATUS) return new PlanStoreError('unauthorized', messageOf(error));
  if (error && typeof error === 'object' && 'error' in error) {
    const body = error as { error: unknown; message?: unknown; details?: unknown };
    const code = typeof body.error === 'string' ? SERVER_CODES[body.error] : undefined;
    const details =
      body.details && typeof body.details === 'object'
        ? (body.details as Record<string, unknown>)
        : {};
    return new PlanStoreError(code ?? 'unknown', String(body.message ?? body.error), details);
  }
  return new PlanStoreError('unknown', messageOf(error));
}

export function isRunGone(error: unknown): boolean {
  if (!error) return false;
  const { code } = toPlanStoreError(error);
  return code === 'run_stopped' || code === 'run_not_found';
}

export type PlanLoadFailure = 'wrong-date' | 'retry';

export function planLoadFailure(error: unknown): PlanLoadFailure {
  return toPlanStoreError(error).code === 'date_out_of_range' ? 'wrong-date' : 'retry';
}

export type PlanAction = 'start' | 'tick' | 'catchUp' | 'stop' | 'invite' | 'leave' | 'remove' | 'newLink' | 'closeRemoval' | 'join';

const ACTION_FAILED: Record<PlanAction, string> = {
  start: 'reading_plans.errors.startFailed',
  tick: 'reading_plans.errors.tickFailed',
  catchUp: 'reading_plans.errors.catchUpFailed',
  stop: 'reading_plans.errors.stopFailed',
  invite: 'reading_plans.friends.inviteFailed',
  leave: 'reading_plans.friends.leave.failed',
  remove: 'reading_plans.friends.remove.failed',
  newLink: 'reading_plans.friends.newLink.failed',
  closeRemoval: 'reading_plans.friends.removed.failed',
  join: 'invitation.screen.failed',
};

/**
 * Failures that have their own message whatever the reader was doing, because "try again" would
 * be the wrong advice or not enough.
 */
const CAUSE_MESSAGE: Partial<Record<PlanErrorCode, string>> = {
  date_out_of_range: 'reading_plans.errors.wrongDateAction',
  network: 'reading_plans.errors.offlineAction',
  unauthorized: 'reading_plans.errors.signedOutAction',
  feature_disabled: 'reading_plans.errors.notAvailableYet',
  too_many_requests: 'reading_plans.errors.tooManyRequests',
  plan_over: 'reading_plans.friends.planOver',
  shared_dates: 'reading_plans.friends.datesStay',
};

export function planActionFailureMessage(action: PlanAction, error: unknown): string {
  return CAUSE_MESSAGE[toPlanStoreError(error).code] ?? ACTION_FAILED[action];
}

/**
 * A failed Start that the server may still have carried out: it can answer with an error after
 * the plan was started, or say "already active" without naming the run. For these the app looks
 * at My Plans before it tells the reader the start failed. The other causes are refusals, sent
 * before anything is started.
 */
export function startMayHaveHappened(error: unknown): boolean {
  const { code } = toPlanStoreError(error);
  return code === 'plan_already_active' || code === 'unknown' || code === 'network';
}
