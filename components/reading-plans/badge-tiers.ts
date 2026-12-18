/**
 * Badge levels. Every badge has the same four: bronze, silver, gold, platinum. What it takes to
 * reach each one is an amount of the thing the badge counts.
 */
import type { Streak } from '@/lib/reading-plans/types';
import type { BadgeEmblemKind } from './badge-emblems';

export const TIERS = ['bronze', 'silver', 'gold', 'platinum'] as const;
export type BadgeTier = (typeof TIERS)[number];

type Amounts = readonly [number, number, number, number];

/**
 * What each level takes: plans, days in a row, highlights, bookmarks, notes, chapters heard,
 * words looked up. Whole Bible is in percent of the Bible's chapters read.
 */
export const TIER_AMOUNTS: Record<BadgeEmblemKind, Amounts> = {
  plan_started: [1, 3, 10, 25],
  plan_completed: [1, 3, 10, 25],
  streak: [7, 30, 100, 365],
  highlights: [1, 10, 50, 100],
  bookmarks: [1, 10, 50, 100],
  notes: [1, 10, 50, 100],
  whole_bible: [10, 25, 50, 100],
  listener: [1, 10, 50, 100],
  word_study: [1, 10, 50, 100],
};

export type TierProgress = {
  /** The level reached, or null before the first */
  tier: BadgeTier | null;
  /** The level being worked toward, or null at platinum */
  next: BadgeTier | null;
  /** How many more it takes to reach `next` */
  remaining: number | null;
  /** How far along the way to `next`, 0 to 100 */
  percent: number;
};

/**
 * Where a badge stands.
 *
 * `reached` decides the level. `running` is what counts toward the next one; it differs only for
 * the streak, whose level comes from the best streak (kept when a streak breaks, like the plan
 * badges are kept when a plan is stopped) while the days still needed count from the streak
 * running now, because they have to be in a row: a best of 9 with 2 running is 28 away from 30.
 */
export function tierProgress(amounts: Amounts, reached: number, running = reached): TierProgress {
  const at = amounts.filter((amount) => amount <= reached).length - 1;
  const tier = at >= 0 ? TIERS[at] : null;
  if (at === TIERS.length - 1) return { tier, next: null, remaining: null, percent: 100 };
  const goal = amounts[at + 1];
  const now = Math.min(Math.max(running, 0), goal);
  // Measured from the level reached, unless what is running has fallen back below it
  const from = at >= 0 && now >= amounts[at] ? amounts[at] : 0;
  return {
    tier,
    next: TIERS[at + 1],
    remaining: goal - now,
    percent: Math.round(((now - from) / (goal - from)) * 100),
  };
}

export type TierStep = { tier: BadgeTier; amount: number; reached: boolean; toGo: number };

/** The four levels of a badge, each with what it takes and how far away it is */
export function tierSteps(amounts: Amounts, reached: number, running = reached): TierStep[] {
  return TIERS.map((tier, index) => ({
    tier,
    amount: amounts[index],
    reached: amounts[index] <= reached,
    toGo: Math.max(amounts[index] - Math.max(running, 0), 0),
  }));
}

/** The streak badge, worked out from the streak the plans already keep */
export function streakProgress(streak: Pick<Streak, 'current' | 'best'>): TierProgress {
  return tierProgress(TIER_AMOUNTS.streak, Math.max(streak.best, streak.current), streak.current);
}

/** The streak level that today's reading reached for the first time, if it did */
export function streakTierJustReached(streak: Pick<Streak, 'current' | 'best'>): BadgeTier | null {
  if (streak.current < streak.best) return null;
  const at = TIER_AMOUNTS.streak.indexOf(streak.current);
  return at === -1 ? null : TIERS[at];
}

/**
 * The level a plan badge reaches at exactly this many plans, if it reaches one. The server also
 * marks 5 plans, which is not a level here: at 5 nothing new has been earned.
 */
export function planTierAt(count: number): BadgeTier | null {
  const at = TIER_AMOUNTS.plan_started.indexOf(count);
  return at === -1 ? null : TIERS[at];
}
