export type PlanErrorCode =
  | 'date_out_of_range'
  | 'plan_already_active'
  | 'run_completed'
  | 'nothing_missed'
  | 'run_stopped'
  | 'segment_not_in_plan'
  | 'unauthorized'
  | 'network'
  | 'unknown';

const SERVER_CODES: Record<string, PlanErrorCode> = {
  DATE_OUT_OF_RANGE: 'date_out_of_range',
  PLAN_ALREADY_ACTIVE: 'plan_already_active',
  RUN_COMPLETED: 'run_completed',
  NOTHING_MISSED: 'nothing_missed',
  RUN_STOPPED: 'run_stopped',
  SEGMENT_NOT_IN_PLAN: 'segment_not_in_plan',
  Unauthorized: 'unauthorized',
};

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

export function toPlanStoreError(error: unknown): PlanStoreError {
  if (error instanceof PlanStoreError) return error;
  if (error instanceof TypeError) return new PlanStoreError('network', error.message);
  if (error && typeof error === 'object' && 'error' in error) {
    const body = error as { error: unknown; message?: unknown; details?: unknown };
    const code = typeof body.error === 'string' ? SERVER_CODES[body.error] : undefined;
    const details =
      body.details && typeof body.details === 'object'
        ? (body.details as Record<string, unknown>)
        : {};
    return new PlanStoreError(code ?? 'unknown', String(body.message ?? body.error), details);
  }
  return new PlanStoreError('unknown', error instanceof Error ? error.message : String(error));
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
  return toPlanStoreError(error).code === 'date_out_of_range'
    ? 'reading_plans.errors.wrongDateAction'
    : ACTION_FAILED[action];
}
