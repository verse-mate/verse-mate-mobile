import {
  deleteReadingPlansMeBySubscriptionId,
  getReadingPlansCatalog,
  getReadingPlansMe,
  getReadingPlansMeBadges,
  getReadingPlansMeBySubscriptionId,
  getReadingPlansMeStreak,
  getReadingPlansPlansBySlug,
  getReadingPlansSearch,
  postReadingPlansMe,
  postReadingPlansMeBySubscriptionIdCatchUp,
  putReadingPlansMeBySubscriptionIdProgress,
} from '@/src/api/generated/sdk.gen';
import type {
  GetReadingPlansCatalogResponse,
  GetReadingPlansMeBySubscriptionIdResponse,
  GetReadingPlansMeResponse,
  GetReadingPlansPlansBySlugResponse,
} from '@/src/api/generated/types.gen';
import { startMayHaveHappened, toPlanStoreError } from './errors';
import type {
  Badge,
  BadgeEarned,
  CoverStyle,
  PlanCard,
  PlanCatalog,
  PlanDetail,
  PlanList,
  Run,
  RunSchedule,
  RunSummary,
  SegmentChange,
  SegmentResult,
  StartResult,
  Streak,
} from './types';

export interface PlanProgressStore {
  list(today: string): Promise<PlanList>;
  get(subscriptionId: string, today: string): Promise<Run>;
  start(slug: string, today: string): Promise<StartResult>;
  setSegment(change: SegmentChange, today: string): Promise<SegmentResult>;
  catchUp(subscriptionId: string, today: string): Promise<Run>;
  /** In a shared plan it also leaves the others, with or without what the reader wrote */
  stop(subscriptionId: string, today: string, deleteComments?: boolean): Promise<void>;
  streak(today: string): Promise<Streak>;
  badges(today: string): Promise<Badge[]>;
}

export function localToday(now: Date = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

type Numeric = string | number;
const num = (value: Numeric) => Number(value);
const numOrNull = (value: Numeric | null) => (value === null ? null : Number(value));

type ApiCard = GetReadingPlansCatalogResponse['shelves'][number]['plans'][number];
type ApiSummary = GetReadingPlansMeResponse['active'][number];
type ApiRun = GetReadingPlansMeBySubscriptionIdResponse;
type ApiSchedule = ApiSummary['schedule'];
type ApiBadgeEarned = { kind: BadgeEarned['kind']; level: Numeric };

function toCard(card: ApiCard): PlanCard {
  return {
    slug: card.slug,
    title: card.title,
    durationDays: num(card.duration_days),
    coverStyle: card.cover_style as CoverStyle,
  };
}

function toSchedule(schedule: ApiSchedule): RunSchedule {
  if (!schedule) return null;
  return schedule.kind === 'on_track'
    ? { kind: 'on_track' }
    : { kind: schedule.kind, count: num(schedule.count) };
}

function toSummary(run: ApiSummary): RunSummary {
  return {
    ...toCard(run),
    subscriptionId: run.subscription_id,
    status: run.status,
    startDate: run.start_date,
    startsOn: run.starts_on,
    groupId: run.group_id,
    dayDue: num(run.day_due),
    completedDays: num(run.completed_days),
    progressPercent: num(run.progress_percent),
    schedule: toSchedule(run.schedule),
    lastReadAt: run.last_read_at,
    completedAt: run.completed_at,
  };
}

export function toRun(run: ApiRun): Run {
  return {
    ...toCard(run),
    subscriptionId: run.subscription_id,
    status: run.status,
    startDate: run.start_date,
    startsOn: run.starts_on,
    groupId: run.group_id,
    endDate: run.end_date,
    today: run.today,
    removedFrom: run.removed_from,
    dayDue: num(run.day_due),
    completedDays: num(run.completed_days),
    progressPercent: num(run.progress_percent),
    schedule: toSchedule(run.schedule),
    completedAt: run.completed_at,
    missedDays: run.missed_days.map((d) => ({
      dayNumber: num(d.day_number),
      date: d.date,
      title: d.title,
    })),
    days: run.days.map((d) => ({
      dayNumber: num(d.day_number),
      date: d.date,
      title: d.title,
      complete: d.complete,
      ticked: d.ticked.map(num),
    })),
  };
}

function toPlanDetail(plan: GetReadingPlansPlansBySlugResponse): PlanDetail {
  return {
    ...toCard(plan),
    description: plan.description,
    languageCode: plan.language_code,
    publisherName: plan.publisher_name,
    publisherUrl: plan.publisher_url,
    days: plan.days.map((day) => ({
      dayNumber: num(day.day_number),
      title: day.title,
      devotional: day.devotional,
      segments: day.segments.map((segment) =>
        segment.kind === 'devotional'
          ? { position: 0 as const, kind: 'devotional' as const, label: segment.label }
          : {
              position: num(segment.position),
              kind: 'passage' as const,
              label: segment.label,
              bookId: num(segment.book_id),
              bookName: segment.book_name,
              chapterStart: num(segment.chapter_start),
              verseStart: numOrNull(segment.verse_start),
              chapterEnd: num(segment.chapter_end),
              verseEnd: numOrNull(segment.verse_end),
            }
      ),
    })),
  };
}

export const toBadgesEarned = (earned: ApiBadgeEarned[]): BadgeEarned[] =>
  earned.map((b) => ({ kind: b.kind, level: num(b.level) }));

type Answer<T> = { data?: T; error?: unknown; response?: Response };

export async function call<T>(request: () => Promise<Answer<T>>): Promise<T> {
  let answer: Answer<T>;
  try {
    answer = await request();
  } catch (error) {
    throw toPlanStoreError(error);
  }
  if (answer.response && !answer.response.ok) {
    throw toPlanStoreError(answer.error, answer.response.status);
  }
  if (answer.error !== undefined) throw toPlanStoreError(answer.error);
  return answer.data as T;
}

export async function fetchPlanCatalog(lang?: string): Promise<PlanCatalog> {
  const data = await call(() =>
    getReadingPlansCatalog({ query: lang ? { lang } : undefined})
  );
  return {
    languageCode: data.language_code,
    shelves: data.shelves.map((s) => ({ slug: s.slug, title: s.title, plans: s.plans.map(toCard) })),
  };
}

export async function searchPlans(q: string, lang?: string): Promise<PlanCard[]> {
  const data = await call(() =>
    getReadingPlansSearch({ query: { q, ...(lang ? { lang } : {}) }})
  );
  return data.plans.map(toCard);
}

export async function fetchPlanDetail(slug: string): Promise<PlanDetail> {
  const data = await call(() => getReadingPlansPlansBySlug({ path: { slug }}));
  return toPlanDetail(data);
}

/**
 * The server can report a failure after it has started the plan, or say the plan is already active
 * without naming the run. So before the reader is told that the start failed, look at their plans:
 * if this one is running, open it instead.
 */
export async function alreadyRunning(slug: string, today: string) {
  const plans = await apiPlanProgressStore.list(today).catch(() => undefined);
  const running = plans?.active.find((run) => run.slug === slug);
  return running && { kind: 'already-active' as const, subscriptionId: running.subscriptionId };
}

export const apiPlanProgressStore: PlanProgressStore = {
  async list(today) {
    const data = await call(() => getReadingPlansMe({ query: { today }}));
    return {
      active: data.active.map(toSummary),
      completed: data.completed.map(toSummary),
      currentStreak: num(data.streak.current),
    };
  },

  async get(subscriptionId, today) {
    const data = await call(() =>
      getReadingPlansMeBySubscriptionId({
        path: { subscriptionId },
        query: { today }
      })
    );
    return toRun(data);
  },

  async start(slug, today) {
    try {
      const data = await call(() => postReadingPlansMe({ body: { slug, today }}));
      return { kind: 'started', run: toRun(data.run), badgesEarned: toBadgesEarned(data.badges_earned) };
    } catch (error) {
      const failure = toPlanStoreError(error);
      const open = failure.details.subscription_id;
      if (failure.code === 'plan_already_active' && typeof open === 'string') {
        return { kind: 'already-active', subscriptionId: open };
      }
      const running = startMayHaveHappened(failure) ? await alreadyRunning(slug, today) : undefined;
      if (running) return running;
      throw failure;
    }
  },

  async setSegment({ subscriptionId, dayNumber, position, completed }, today) {
    const data = await call(() =>
      putReadingPlansMeBySubscriptionIdProgress({
        path: { subscriptionId },
        body: { day_number: dayNumber, position, completed, today }
      })
    );
    return {
      dayNumber: num(data.day_number),
      ticked: data.ticked.map(num),
      dayComplete: data.day_complete,
      dayCompleted: data.day_completed,
      planCompleted: data.plan_completed,
      badgesEarned: toBadgesEarned(data.badges_earned),
    };
  },

  async catchUp(subscriptionId, today) {
    const data = await call(() =>
      postReadingPlansMeBySubscriptionIdCatchUp({
        path: { subscriptionId },
        body: { today }
      })
    );
    return toRun(data);
  },

  async stop(subscriptionId, today, deleteComments) {
    await call(() =>
      deleteReadingPlansMeBySubscriptionId({
        path: { subscriptionId },
        query: { today, ...(deleteComments ? { delete_comments: true } : {}) }
      })
    );
  },

  async streak(today) {
    const data = await call(() => getReadingPlansMeStreak({ query: { today }}));
    return {
      current: num(data.current),
      best: num(data.best),
      today: data.today,
      lastSeven: data.last_seven,
    };
  },

  async badges(today) {
    const data = await call(() => getReadingPlansMeBadges({ query: { today }}));
    return data.badges.map((b) => ({
      kind: b.kind,
      count: num(b.count),
      level: numOrNull(b.level),
      nextLevel: numOrNull(b.next_level),
      remaining: numOrNull(b.remaining),
    }));
  },
};
