export type PlanErrorCode =
  | 'date_out_of_range'
  | 'plan_already_active'
  | 'feature_disabled'
  | 'run_completed'
  | 'nothing_missed'
  | 'run_stopped'
  | 'run_not_found'
  | 'segment_not_in_plan'
  | 'unauthorized'
  | 'network'
  | 'unknown';

const SERVER_CODES: Record<string, PlanErrorCode> = {
  DATE_OUT_OF_RANGE: 'date_out_of_range',
  PLAN_ALREADY_ACTIVE: 'plan_already_active',
  FEATURE_DISABLED: 'feature_disabled',
  RUN_COMPLETED: 'run_completed',
  NOTHING_MISSED: 'nothing_missed',
  RUN_STOPPED: 'run_stopped',
  SEGMENT_NOT_IN_PLAN: 'segment_not_in_plan',
  NOT_FOUND: 'run_not_found',
  UNAUTHORIZED: 'unauthorized',
};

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

function messageOf(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error) return String(error.message);
  return error instanceof Error ? error.message : String(error);
}

export function toPlanStoreError(error: unknown, status?: number): PlanStoreError {
  if (error instanceof PlanStoreError) return error;
  if (error instanceof TypeError) return new PlanStoreError('network', error.message);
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

export type PlanAction = 'start' | 'tick' | 'catchUp' | 'stop';

const ACTION_FAILED: Record<PlanAction, string> = {
  start: 'reading_plans.errors.startFailed',
  tick: 'reading_plans.errors.tickFailed',
  catchUp: 'reading_plans.errors.catchUpFailed',
  stop: 'reading_plans.errors.stopFailed',
};

export function planActionFailureMessage(action: PlanAction, error: unknown): string {
  const { code } = toPlanStoreError(error);
  if (code === 'date_out_of_range') return 'reading_plans.errors.wrongDateAction';
  if (code === 'feature_disabled') return 'reading_plans.errors.notAvailableYet';
  return ACTION_FAILED[action];
}
