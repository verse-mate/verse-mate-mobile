import {
  planTierAt,
  streakProgress,
  streakTierJustReached,
  TIER_AMOUNTS,
  tierProgress,
  tierSteps,
} from '@/components/reading-plans/badge-tiers';

describe('tierProgress', () => {
  it('is not earned at nothing', () => {
    expect(tierProgress(TIER_AMOUNTS.highlights, 0)).toEqual({
      tier: null,
      next: 'bronze',
      remaining: 1,
      percent: 0,
    });
  });

  it('reaches each level at its amount', () => {
    const tierAt = (count: number) => tierProgress(TIER_AMOUNTS.highlights, count).tier;
    expect(tierAt(1)).toBe('bronze');
    expect(tierAt(9)).toBe('bronze');
    expect(tierAt(10)).toBe('silver');
    expect(tierAt(50)).toBe('gold');
    expect(tierAt(100)).toBe('platinum');
  });

  it('measures the way to the next level from the level reached', () => {
    expect(tierProgress(TIER_AMOUNTS.highlights, 12)).toEqual({
      tier: 'silver',
      next: 'gold',
      remaining: 38,
      percent: 5,
    });
  });

  it('has nowhere left to go at platinum', () => {
    expect(tierProgress(TIER_AMOUNTS.highlights, 140)).toEqual({
      tier: 'platinum',
      next: null,
      remaining: null,
      percent: 100,
    });
  });

  it('counts plans to the levels 1, 3, 10 and 25', () => {
    expect(tierProgress(TIER_AMOUNTS.plan_completed, 5)).toEqual({
      tier: 'silver',
      next: 'gold',
      remaining: 5,
      percent: 29,
    });
  });
});

describe('streakProgress', () => {
  it('is not earned before seven days in a row', () => {
    expect(streakProgress({ current: 3, best: 6 })).toEqual({
      tier: null,
      next: 'bronze',
      remaining: 4,
      percent: 43,
    });
  });

  it('is earned at seven and keeps the level when the streak breaks', () => {
    expect(streakProgress({ current: 7, best: 7 }).tier).toBe('bronze');
    expect(streakProgress({ current: 0, best: 9 }).tier).toBe('bronze');
  });

  it('counts what is left from the streak running now, since the days must be in a row', () => {
    expect(streakProgress({ current: 2, best: 9 })).toEqual({
      tier: 'bronze',
      next: 'silver',
      remaining: 28,
      percent: 7,
    });
  });

  it('goes on to a year in a row', () => {
    expect(streakProgress({ current: 112, best: 112 })).toEqual({
      tier: 'gold',
      next: 'platinum',
      remaining: 253,
      percent: 5,
    });
    expect(streakProgress({ current: 365, best: 365 }).tier).toBe('platinum');
  });

  it('trusts a running streak longer than the recorded best', () => {
    expect(streakProgress({ current: 31, best: 30 }).tier).toBe('silver');
  });
});

describe('tierSteps', () => {
  it('lists the four levels with what each takes and how far away it is', () => {
    expect(tierSteps(TIER_AMOUNTS.highlights, 12)).toEqual([
      { tier: 'bronze', amount: 1, reached: true, toGo: 0 },
      { tier: 'silver', amount: 10, reached: true, toGo: 0 },
      { tier: 'gold', amount: 50, reached: false, toGo: 38 },
      { tier: 'platinum', amount: 100, reached: false, toGo: 88 },
    ]);
  });

  it('keeps a streak level reached before, and counts the rest from the streak running now', () => {
    const steps = tierSteps(TIER_AMOUNTS.streak, 9, 2);
    expect(steps[0]).toEqual({ tier: 'bronze', amount: 7, reached: true, toGo: 5 });
    expect(steps[1]).toEqual({ tier: 'silver', amount: 30, reached: false, toGo: 28 });
  });
});

describe('streakTierJustReached', () => {
  it('is the level on the day the streak gets there', () => {
    expect(streakTierJustReached({ current: 7, best: 7 })).toBe('bronze');
    expect(streakTierJustReached({ current: 30, best: 30 })).toBe('silver');
    expect(streakTierJustReached({ current: 365, best: 365 })).toBe('platinum');
  });

  it('is nothing on any other day, or when the level was reached before', () => {
    expect(streakTierJustReached({ current: 6, best: 6 })).toBeNull();
    expect(streakTierJustReached({ current: 8, best: 8 })).toBeNull();
    expect(streakTierJustReached({ current: 7, best: 12 })).toBeNull();
  });
});

describe('planTierAt', () => {
  it('is the level a plan count reaches exactly', () => {
    expect(planTierAt(1)).toBe('bronze');
    expect(planTierAt(3)).toBe('silver');
    expect(planTierAt(10)).toBe('gold');
    expect(planTierAt(25)).toBe('platinum');
  });

  it('is nothing at 5 plans, which the server marks but is not a level here', () => {
    expect(planTierAt(5)).toBeNull();
  });
});
