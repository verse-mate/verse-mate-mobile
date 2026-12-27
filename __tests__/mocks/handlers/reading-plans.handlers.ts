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
type BadgeKind = 'plan_started' | 'plan_completed';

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

const DESCRIPTIONS: Record<string, string> = {
  [mockGospelsCard.slug]: 'Read the four Gospels in a month.',
  [mockPsalmsCard.slug]: 'Pray through the songs of Israel, five a day.',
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
  description: DESCRIPTIONS[mockGospelsCard.slug],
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

const BADGE_LEVELS = [1, 3, 5, 10, 25];

export const MOCK_ACCOUNT = 'user-1';

export const mockRunId = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

export type StoredRun = {
  subscriptionId: string;
  owner: string;
  slug: string;
  startDate: string;
  countsFrom: number;
  groupId: string | null;
  removedFrom: string | null;
  status: 'active' | 'completed' | 'stopped';
  ticked: Map<number, Set<number>>;
  createdSeq: number;
  lastReadSeq: number | null;
  completedSeq: number | null;
};

type ReadingDay = { owner: string; date: string; subscriptionId: string; dayNumber: number };

let runs: StoredRun[] = [];
let nextRunNumber = 1;
let clock = 0;
let readingDays: ReadingDay[] = [];
let account: string | null = MOCK_ACCOUNT;

/** The runs whose reader took their comments along when they stopped the plan */
export const mockStoppedWithoutComments: string[] = [];

export function resetMockReadingPlans(): void {
  mockStoppedWithoutComments.length = 0;
  runs = [];
  nextRunNumber = 1;
  clock = 0;
  readingDays = [];
  account = MOCK_ACCOUNT;
}

export function setMockReadingPlansAccount(next: string | null): void {
  account = next;
}

const tickClock = () => {
  clock += 1;
  return clock;
};

const seqTime = (seq: number) => new Date(Date.UTC(2026, 0, 1) + seq * 1000).toISOString();

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

function streaks(dates: string[], today: string) {
  const sorted = [...new Set(dates)].sort();
  let best = 0;
  let run = 0;
  let previous: string | undefined;
  for (const date of sorted) {
    run = previous !== undefined && daysBetween(previous, date) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    previous = date;
  }
  const read = new Set(sorted);
  let cursor = read.has(today) ? today : addDays(today, -1);
  let current = 0;
  while (read.has(cursor)) {
    current += 1;
    cursor = addDays(cursor, -1);
  }
  return { current, best };
}

function badgeLevel(count: number) {
  const reached = BADGE_LEVELS.filter((level) => level <= count);
  const next = BADGE_LEVELS.find((level) => level > count) ?? null;
  return {
    count,
    level: reached.at(-1) ?? null,
    next_level: next,
    remaining: next === null ? null : next - count,
  };
}

const crossed = (kind: BadgeKind, before: number, after: number) =>
  BADGE_LEVELS.filter((level) => level > before && level <= after).map((level) => ({
    kind,
    level,
  }));

function positionsOf(plan: PlanDetail, dayNumber: number): number[] {
  const day = plan.days.find((d) => Number(d.day_number) === dayNumber);
  return day ? day.segments.map((s) => Number(s.position)) : [];
}

function isDayComplete(run: StoredRun, plan: PlanDetail, dayNumber: number): boolean {
  const ticked = run.ticked.get(dayNumber) ?? new Set<number>();
  return positionsOf(plan, dayNumber).every((p) => ticked.has(p));
}

export function toRun(run: StoredRun, today: string): Run {
  const plan = PLANS[run.slug];
  const duration = Number(plan.duration_days);
  const active = run.status === 'active';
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
  const missed = active
    ? days.filter((d) => !d.complete && d.date < today && d.day_number >= run.countsFrom)
    : [];
  const ahead = days.filter((d) => d.complete && d.date > today);
  const completedDays = days.filter((d) => d.complete).length;
  const schedule: Run['schedule'] = !active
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
    status: active ? 'active' : 'completed',
    start_date: run.startDate,
    starts_on: active && run.startDate > today ? run.startDate : null,
    end_date: addDays(run.startDate, duration - 1),
    today,
    day_due: active
      ? Math.min(Math.max(daysBetween(run.startDate, today) + 1, 1), duration)
      : duration,
    completed_days: completedDays,
    progress_percent: Math.round((completedDays / duration) * 100),
    schedule,
    group_id: run.groupId,
    removed_from: run.groupId ? null : run.removedFrom,
    missed_days: missed.map((d) => ({ day_number: d.day_number, date: d.date, title: d.title })),
    completed_at: run.completedSeq === null ? null : seqTime(run.completedSeq),
    days,
  };
}

export function apiError(
  status: number,
  error: string,
  message: string,
  details?: Record<string, unknown>
) {
  return HttpResponse.json({ error, message, ...(details ? { details } : {}) }, { status });
}

export const invalidBearer = () =>
  HttpResponse.json({ name: 'Error', message: 'Invalid bearer token' }, { status: 401 });

const notFound = () => apiError(404, 'NOT_FOUND', 'Reading plan not found');
const stopped = () => apiError(404, 'RUN_STOPPED', 'This plan was stopped');
const finished = () =>
  apiError(409, 'RUN_COMPLETED', 'This plan is finished and can no longer change');
const noSuchPlan = () => apiError(404, 'NOT_FOUND', 'No reading plan has that name');

export function ownRun(
  owner: string,
  subscriptionId: string | readonly string[] | undefined
): { run: StoredRun } | { refusal: Response } {
  const run = runs.find((r) => r.subscriptionId === subscriptionId && r.owner === owner);
  if (!run) return { refusal: notFound() };
  if (run.status === 'stopped') return { refusal: stopped() };
  return { run };
}

function todayParam(request: Request): string {
  return new URL(request.url).searchParams.get('today') ?? '';
}

const ownedBy = (owner: string) => runs.filter((r) => r.owner === owner);
const datesOf = (owner: string) => readingDays.filter((d) => d.owner === owner).map((d) => d.date);

function badgeCounts(owner: string) {
  const mine = ownedBy(owner);
  return {
    started: mine.length,
    completed: mine.filter((r) => r.status === 'completed').length,
  };
}

export function openMockRun(owner: string, slug: string, startDate: string) {
  const { started } = badgeCounts(owner);
  const run: StoredRun = {
    subscriptionId: mockRunId(nextRunNumber++),
    owner,
    slug,
    startDate,
    countsFrom: 1,
    groupId: null,
    removedFrom: null,
    status: 'active',
    ticked: new Map(),
    createdSeq: tickClock(),
    lastReadSeq: null,
    completedSeq: null,
  };
  runs.push(run);
  return { run, badges: crossed('plan_started', started, started + 1) };
}

export const mockAccount = () => account;

export const mockPlan = (slug: string): PlanDetail | undefined => PLANS[slug];

export const activeMockRun = (owner: string, slug: string) =>
  ownedBy(owner).find((r) => r.slug === slug && r.status === 'active');

export const mockRunIn = (groupId: string) => runs.find((r) => r.groupId === groupId);

export const mockRunRemovedFrom = (groupId: string) => runs.find((r) => r.removedFrom === groupId);

export const finishedMockDays = (run: StoredRun) =>
  PLANS[run.slug].days
    .map((day) => Number(day.day_number))
    .filter((day) => isDayComplete(run, PLANS[run.slug], day));

export const readingPlansHandlers = [
  http.get(`${BASE}/catalog`, () => HttpResponse.json(mockCatalog)),

  http.get(`${BASE}/search`, ({ request }) => {
    const words = (new URL(request.url).searchParams.get('q') ?? '')
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);
    if (words.length === 0) return HttpResponse.json({ plans: [] });
    const cards = [mockGospelsCard, mockPsalmsCard]
      .filter((card) => {
        const haystacks = [card.title, DESCRIPTIONS[card.slug] ?? ''].map((s) => s.toLowerCase());
        return words.every((w) => haystacks.some((h) => h.includes(w)));
      })
      .sort((a, b) => a.title.localeCompare(b.title));
    return HttpResponse.json({ plans: cards });
  }),

  http.get(`${BASE}/plans/:slug`, ({ params }) => {
    const plan = PLANS[String(params.slug)];
    return plan ? HttpResponse.json(plan) : noSuchPlan();
  }),

  http.get(`${BASE}/me/streak`, ({ request }) => {
    if (!account) return invalidBearer();
    const today = todayParam(request);
    const dates = datesOf(account);
    const read = new Set(dates);
    const body: GetReadingPlansMeStreakResponse = {
      ...streaks(dates, today),
      today,
      last_seven: Array.from({ length: 7 }, (_, i) => {
        const date = addDays(today, i - 6);
        return { date, read: read.has(date) };
      }),
    };
    return HttpResponse.json(body);
  }),

  http.get(`${BASE}/me/badges`, () => {
    if (!account) return invalidBearer();
    const { started, completed } = badgeCounts(account);
    const body: GetReadingPlansMeBadgesResponse = {
      badges: [
        { kind: 'plan_started', ...badgeLevel(started) },
        { kind: 'plan_completed', ...badgeLevel(completed) },
      ],
    };
    return HttpResponse.json(body);
  }),

  http.get(`${BASE}/me`, ({ request }) => {
    if (!account) return invalidBearer();
    const today = todayParam(request);
    const listed = ownedBy(account)
      .filter((r) => r.status !== 'stopped')
      .sort(
        (a, b) =>
          (b.lastReadSeq ?? Number.NEGATIVE_INFINITY) -
            (a.lastReadSeq ?? Number.NEGATIVE_INFINITY) || b.createdSeq - a.createdSeq
      );
    const summary = (stored: StoredRun) => {
      const {
        days: _days,
        missed_days: _missed,
        end_date: _end,
        today: _today,
        removed_from: _removed,
        ...rest
      } = toRun(stored, today);
      return {
        ...rest,
        last_read_at: stored.lastReadSeq === null ? null : seqTime(stored.lastReadSeq),
      };
    };
    const body: GetReadingPlansMeResponse = {
      active: listed.filter((r) => r.status === 'active').map(summary),
      completed: listed
        .filter((r) => r.status === 'completed')
        .sort((a, b) => (b.completedSeq ?? 0) - (a.completedSeq ?? 0))
        .map(summary),
      streak: { current: streaks(datesOf(account), today).current },
    };
    return HttpResponse.json(body);
  }),

  http.post(`${BASE}/me`, async ({ request }) => {
    if (!account) return invalidBearer();
    const owner = account;
    const { slug, today } = (await request.json()) as { slug: string; today: string };
    if (!PLANS[slug]) return noSuchPlan();
    const open = activeMockRun(owner, slug);
    if (open) {
      return apiError(409, 'PLAN_ALREADY_ACTIVE', 'You are already following this plan', {
        subscription_id: open.subscriptionId,
      });
    }
    const { run, badges } = openMockRun(owner, slug, today);
    const body: PostReadingPlansMeResponse = { run: toRun(run, today), badges_earned: badges };
    return HttpResponse.json(body);
  }),

  http.get(`${BASE}/me/:subscriptionId`, ({ params, request }) => {
    if (!account) return invalidBearer();
    const found = ownRun(account, params.subscriptionId);
    if ('refusal' in found) return found.refusal;
    return HttpResponse.json(toRun(found.run, todayParam(request)));
  }),

  http.delete(`${BASE}/me/:subscriptionId`, ({ params, request }) => {
    if (!account) return invalidBearer();
    const found = ownRun(account, params.subscriptionId);
    if ('refusal' in found) return found.refusal;
    const { run } = found;
    if (run.status === 'completed') return finished();
    run.status = 'stopped';
    if (new URL(request.url).searchParams.get('delete_comments') === 'true')
      mockStoppedWithoutComments.push(run.subscriptionId);
    run.groupId = null;
    run.ticked.clear();
    return HttpResponse.json(true);
  }),

  http.put(`${BASE}/me/:subscriptionId/progress`, async ({ params, request }) => {
    if (!account) return invalidBearer();
    const owner = account;
    const found = ownRun(owner, params.subscriptionId);
    if ('refusal' in found) return found.refusal;
    const { run } = found;
    if (run.status === 'completed') return finished();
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
      return apiError(400, 'SEGMENT_NOT_IN_PLAN', 'That plan day has no such segment');
    }
    const wasComplete = isDayComplete(run, plan, dayNumber);
    const ticked = run.ticked.get(dayNumber) ?? new Set<number>();
    if (body.completed) {
      ticked.add(position);
      run.lastReadSeq = tickClock();
    } else {
      ticked.delete(position);
    }
    run.ticked.set(dayNumber, ticked);
    const dayComplete = isDayComplete(run, plan, dayNumber);
    const dayCompleted = dayComplete && !wasComplete;
    if (dayCompleted) {
      const already = readingDays.some(
        (d) =>
          d.subscriptionId === run.subscriptionId &&
          d.dayNumber === dayNumber &&
          d.date === body.today
      );
      if (!already) {
        readingDays.push({
          owner,
          date: body.today,
          subscriptionId: run.subscriptionId,
          dayNumber,
        });
      }
    } else if (wasComplete && !dayComplete) {
      readingDays = readingDays.filter(
        (d) =>
          !(
            d.subscriptionId === run.subscriptionId &&
            d.dayNumber === dayNumber &&
            d.date === body.today
          )
      );
    }
    let planCompleted = false;
    const badgesEarned: { kind: BadgeKind; level: number }[] = [];
    if (dayCompleted && plan.days.every((d) => isDayComplete(run, plan, Number(d.day_number)))) {
      const before = badgeCounts(owner).completed;
      run.status = 'completed';
      run.completedSeq = tickClock();
      planCompleted = true;
      badgesEarned.push(...crossed('plan_completed', before, before + 1));
    }
    const response: PutReadingPlansMeBySubscriptionIdProgressResponse = {
      day_number: dayNumber,
      ticked: [...ticked].sort((a, b) => a - b),
      day_complete: dayComplete,
      day_completed: dayCompleted,
      plan_completed: planCompleted,
      badges_earned: badgesEarned,
    };
    return HttpResponse.json(response);
  }),

  http.post(`${BASE}/me/:subscriptionId/catch-up`, async ({ params, request }) => {
    if (!account) return invalidBearer();
    const found = ownRun(account, params.subscriptionId);
    if ('refusal' in found) return found.refusal;
    const { run } = found;
    if (run.status === 'completed') return finished();
    const { today } = (await request.json()) as { today: string };
    const current = toRun(run, today);
    if (current.missed_days.length === 0) {
      return apiError(409, 'NOTHING_MISSED', 'No day of this plan is missed');
    }
    const plan = PLANS[run.slug];
    let lastComplete = 0;
    while (lastComplete < plan.days.length && isDayComplete(run, plan, lastComplete + 1)) {
      lastComplete += 1;
    }
    run.startDate = addDays(today, -lastComplete);
    return HttpResponse.json(toRun(run, today));
  }),
];
