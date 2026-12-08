import { HttpResponse, http } from 'msw';
import type {
  GetReadingPlansCatalogResponse,
  GetReadingPlansMeBadgesResponse,
  GetReadingPlansMeBySubscriptionIdResponse,
  GetReadingPlansMeResponse,
  GetReadingPlansMeStreakResponse,
  GetReadingPlansPlansBySlugResponse,
  PostReadingPlansMeResponse,
  PutReadingPlansMeBySubscriptionIdProgressResponse,
} from '../../../src/api/generated/types.gen';

const BASE = 'http://localhost:4000/reading-plans';

type PlanCard = GetReadingPlansCatalogResponse['shelves'][number]['plans'][number];
type PlanDetail = GetReadingPlansPlansBySlugResponse;
type PlanDay = PlanDetail['days'][number];
type Run = GetReadingPlansMeBySubscriptionIdResponse;

export const mockGospelsCard: PlanCard = {
  slug: 'gospels-in-30-days',
  title: 'The Gospels in 30 Days',
  duration_days: 30,
  cover_style: 'ink',
};

export const mockPsalmsCard: PlanCard = {
  slug: 'psalms-in-30-days',
  title: 'Psalms in 30 Days',
  duration_days: 30,
  cover_style: 'soft',
};

export const mockCatalog: GetReadingPlansCatalogResponse = {
  language_code: 'en',
  shelves: [
    { slug: 'popular', title: 'Popular', plans: [mockGospelsCard, mockPsalmsCard] },
    { slug: 'gospels', title: 'The Gospels', plans: [mockGospelsCard] },
  ],
};

function passageDay(dayNumber: number): PlanDay {
  return {
    day_number: dayNumber,
    title: `Luke ${dayNumber}`,
    devotional: null,
    segments: [
      {
        position: 1,
        kind: 'passage',
        label: `Luke ${dayNumber}`,
        book_id: 42,
        book_name: 'Luke',
        chapter_start: dayNumber,
        verse_start: null,
        chapter_end: dayNumber,
        verse_end: null,
      },
    ],
  };
}

export const mockGospelsPlan: PlanDetail = {
  slug: mockGospelsCard.slug,
  title: mockGospelsCard.title,
  description: 'Read the four Gospels in a month.',
  duration_days: 30,
  cover_style: 'ink',
  language_code: 'en',
  publisher_name: 'VerseMate',
  publisher_url: null,
  days: [
    {
      day_number: 1,
      title: 'The Word became flesh',
      devotional: { text: 'In the beginning was the Word.', credit: 'VerseMate' },
      segments: [
        { position: 0, kind: 'devotional', label: 'Devotional' },
        {
          position: 1,
          kind: 'passage',
          label: 'Luke 1:5-25',
          book_id: 42,
          book_name: 'Luke',
          chapter_start: 1,
          verse_start: 5,
          chapter_end: 1,
          verse_end: 25,
        },
        {
          position: 2,
          kind: 'passage',
          label: 'John 1',
          book_id: 43,
          book_name: 'John',
          chapter_start: 1,
          verse_start: null,
          chapter_end: 1,
          verse_end: null,
        },
      ],
    },
    ...Array.from({ length: 29 }, (_, i) => passageDay(i + 2)),
  ],
};

const PLANS: Record<string, PlanDetail> = { [mockGospelsPlan.slug]: mockGospelsPlan };

type StoredRun = {
  subscriptionId: string;
  slug: string;
  startDate: string;
  status: 'active' | 'completed' | 'stopped';
  ticked: Map<number, Set<number>>;
};

let runs: StoredRun[] = [];
let nextRunNumber = 1;
let readingDates = new Set<string>();

export function resetMockReadingPlans(): void {
  runs = [];
  nextRunNumber = 1;
  readingDates = new Set();
}

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

function positionsOf(plan: PlanDetail, dayNumber: number): number[] {
  const day = plan.days.find((d) => Number(d.day_number) === dayNumber);
  return day ? day.segments.map((s) => Number(s.position)) : [];
}

function isDayComplete(run: StoredRun, plan: PlanDetail, dayNumber: number): boolean {
  const ticked = run.ticked.get(dayNumber) ?? new Set<number>();
  return positionsOf(plan, dayNumber).every((p) => ticked.has(p));
}

function toRun(run: StoredRun, today: string): Run {
  const plan = PLANS[run.slug];
  const duration = Number(plan.duration_days);
  const days = plan.days.map((d) => {
    const dayNumber = Number(d.day_number);
    return {
      day_number: dayNumber,
      date: addDays(run.startDate, dayNumber - 1),
      title: d.title,
      complete: isDayComplete(run, plan, dayNumber),
      ticked: [...(run.ticked.get(dayNumber) ?? [])].sort((a, b) => a - b),
    };
  });
  const missed = days.filter((d) => !d.complete && d.date < today);
  const ahead = days.filter((d) => d.complete && d.date > today);
  const completedDays = days.filter((d) => d.complete).length;
  const schedule: Run['schedule'] =
    run.status === 'completed'
      ? null
      : missed.length > 0
        ? { kind: 'behind', count: missed.length }
        : ahead.length > 0
          ? { kind: 'ahead', count: ahead.length }
          : { kind: 'on_track' };
  return {
    subscription_id: run.subscriptionId,
    slug: plan.slug,
    title: plan.title,
    duration_days: duration,
    cover_style: plan.cover_style,
    status: run.status === 'completed' ? 'completed' : 'active',
    start_date: run.startDate,
    end_date: addDays(run.startDate, duration - 1),
    today,
    day_due: Math.min(Math.max(daysBetween(run.startDate, today) + 1, 1), duration),
    completed_days: completedDays,
    progress_percent: Math.round((completedDays / duration) * 100),
    schedule,
    missed_days: missed.map((d) => ({ day_number: d.day_number, date: d.date, title: d.title })),
    completed_at: run.status === 'completed' ? `${today}T12:00:00.000Z` : null,
    days,
  };
}

function apiError(status: number, error: string, details?: Record<string, unknown>) {
  return HttpResponse.json({ error, message: error, ...(details ? { details } : {}) }, { status });
}

function liveRun(subscriptionId: string | readonly string[] | undefined): StoredRun | undefined {
  return runs.find((r) => r.subscriptionId === subscriptionId && r.status !== 'stopped');
}

function todayParam(request: Request): string {
  return new URL(request.url).searchParams.get('today') ?? '';
}

export const readingPlansHandlers = [
  http.get(`${BASE}/catalog`, () => HttpResponse.json(mockCatalog)),

  http.get(`${BASE}/search`, ({ request }) => {
    const words = (new URL(request.url).searchParams.get('q') ?? '')
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);
    const cards = [mockGospelsCard, mockPsalmsCard].filter((card) =>
      words.every((w) => card.title.toLowerCase().includes(w))
    );
    return HttpResponse.json({ plans: cards });
  }),

  http.get(`${BASE}/plans/:slug`, ({ params }) => {
    const plan = PLANS[String(params.slug)];
    return plan ? HttpResponse.json(plan) : apiError(404, 'PLAN_NOT_FOUND');
  }),

  http.get(`${BASE}/me/streak`, ({ request }) => {
    const today = todayParam(request);
    const body: GetReadingPlansMeStreakResponse = {
      current: readingDates.has(today) ? 1 : 0,
      best: readingDates.size > 0 ? 1 : 0,
      today,
      last_seven: Array.from({ length: 7 }, (_, i) => {
        const date = addDays(today, i - 6);
        return { date, read: readingDates.has(date) };
      }),
    };
    return HttpResponse.json(body);
  }),

  http.get(`${BASE}/me/badges`, () => {
    const started = runs.length;
    const completed = runs.filter((r) => r.status === 'completed').length;
    const badge = (kind: 'plan_started' | 'plan_completed', count: number) => ({
      kind,
      count,
      level: count >= 1 ? 1 : null,
      next_level: 3,
      remaining: 3 - count,
    });
    const body: GetReadingPlansMeBadgesResponse = {
      badges: [badge('plan_started', started), badge('plan_completed', completed)],
    };
    return HttpResponse.json(body);
  }),

  http.get(`${BASE}/me`, ({ request }) => {
    const today = todayParam(request);
    const listed = runs.filter((r) => r.status !== 'stopped').map((r) => toRun(r, today));
    const card = ({
      days: _days,
      missed_days: _missed,
      end_date: _end,
      today: _today,
      ...rest
    }: Run) => ({
      ...rest,
      last_read_at: null,
    });
    const body: GetReadingPlansMeResponse = {
      active: listed.filter((r) => r.status === 'active').map(card),
      completed: listed.filter((r) => r.status === 'completed').map(card),
      streak: { current: readingDates.has(today) ? 1 : 0 },
    };
    return HttpResponse.json(body);
  }),

  http.post(`${BASE}/me`, async ({ request }) => {
    const { slug, today } = (await request.json()) as { slug: string; today: string };
    if (!PLANS[slug]) return apiError(404, 'PLAN_NOT_FOUND');
    const open = runs.find((r) => r.slug === slug && r.status === 'active');
    if (open) return apiError(409, 'PLAN_ALREADY_ACTIVE', { subscription_id: open.subscriptionId });
    const run: StoredRun = {
      subscriptionId: `run-${nextRunNumber++}`,
      slug,
      startDate: today,
      status: 'active',
      ticked: new Map(),
    };
    runs.push(run);
    const body: PostReadingPlansMeResponse = {
      run: toRun(run, today),
      badges_earned: runs.length === 1 ? [{ kind: 'plan_started', level: 1 }] : [],
    };
    return HttpResponse.json(body);
  }),

  http.get(`${BASE}/me/:subscriptionId`, ({ params, request }) => {
    const run = liveRun(params.subscriptionId);
    return run ? HttpResponse.json(toRun(run, todayParam(request))) : apiError(404, 'RUN_STOPPED');
  }),

  http.delete(`${BASE}/me/:subscriptionId`, ({ params }) => {
    const run = liveRun(params.subscriptionId);
    if (!run) return apiError(404, 'RUN_STOPPED');
    if (run.status === 'completed') return apiError(409, 'RUN_COMPLETED');
    run.status = 'stopped';
    run.ticked.clear();
    return HttpResponse.json(true);
  }),

  http.put(`${BASE}/me/:subscriptionId/progress`, async ({ params, request }) => {
    const run = liveRun(params.subscriptionId);
    if (!run) return apiError(404, 'RUN_STOPPED');
    if (run.status === 'completed') return apiError(409, 'RUN_COMPLETED');
    const body = (await request.json()) as {
      day_number: number;
      position: number;
      completed: boolean;
      today: string;
    };
    const plan = PLANS[run.slug];
    const dayNumber = Number(body.day_number);
    const position = Number(body.position);
    if (!positionsOf(plan, dayNumber).includes(position)) {
      return apiError(400, 'SEGMENT_NOT_IN_PLAN');
    }
    const wasComplete = isDayComplete(run, plan, dayNumber);
    const ticked = run.ticked.get(dayNumber) ?? new Set<number>();
    if (body.completed) ticked.add(position);
    else ticked.delete(position);
    run.ticked.set(dayNumber, ticked);
    const dayComplete = isDayComplete(run, plan, dayNumber);
    if (dayComplete && !wasComplete) readingDates.add(body.today);
    const planCompleted = plan.days.every((d) => isDayComplete(run, plan, Number(d.day_number)));
    if (planCompleted) run.status = 'completed';
    const response: PutReadingPlansMeBySubscriptionIdProgressResponse = {
      day_number: dayNumber,
      ticked: [...ticked].sort((a, b) => a - b),
      day_complete: dayComplete,
      day_completed: dayComplete && !wasComplete,
      plan_completed: planCompleted,
      badges_earned: planCompleted ? [{ kind: 'plan_completed', level: 1 }] : [],
    };
    return HttpResponse.json(response);
  }),

  http.post(`${BASE}/me/:subscriptionId/catch-up`, async ({ params, request }) => {
    const run = liveRun(params.subscriptionId);
    if (!run) return apiError(404, 'RUN_STOPPED');
    if (run.status === 'completed') return apiError(409, 'RUN_COMPLETED');
    const { today } = (await request.json()) as { today: string };
    const current = toRun(run, today);
    if (current.missed_days.length === 0) return apiError(409, 'NOTHING_MISSED');
    const plan = PLANS[run.slug];
    let lastComplete = 0;
    while (lastComplete < plan.days.length && isDayComplete(run, plan, lastComplete + 1)) {
      lastComplete += 1;
    }
    run.startDate = addDays(today, -lastComplete);
    return HttpResponse.json(toRun(run, today));
  }),
];
