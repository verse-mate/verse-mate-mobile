import type { BadgeEarned, BadgeKind, PlanSegment, Run, Streak } from '@/lib/reading-plans/types';

/**
 * The streak once a plan day has been finished today. The dialog that says "Day complete" opens
 * before the streak has been read again, so it counts today in itself; when the fresh streak
 * arrives it already has today, and this changes nothing.
 */
export function streakWithToday(streak: Streak): Streak {
  const today = streak.lastSeven.find((d) => d.date === streak.today);
  if (!today || today.read) return streak;
  const current = streak.current + 1;
  return {
    ...streak,
    current,
    best: Math.max(streak.best, current),
    lastSeven: streak.lastSeven.map((d) => (d.date === streak.today ? { ...d, read: true } : d)),
  };
}

export function continueDayAfter(run: Pick<Run, 'days'>, completedDay: number): number | null {
  const open = run.days.filter((d) => !d.complete && d.dayNumber !== completedDay);
  return open.find((d) => d.dayNumber > completedDay)?.dayNumber ?? open[0]?.dayNumber ?? null;
}

export type PassageHere = {
  mark: { start: number; end: number | null } | null;
  endVerse: number | null;
  last: boolean;
};

export function passageInChapter(
  segment: Extract<PlanSegment, { kind: 'passage' }>,
  bookId: number,
  chapter: number
): PassageHere | null {
  if (segment.bookId !== bookId) return null;
  if (chapter < segment.chapterStart || chapter > segment.chapterEnd) return null;
  const last = chapter === segment.chapterEnd;
  const endVerse = last ? segment.verseEnd : null;
  if (segment.verseStart === null && segment.verseEnd === null) {
    return { mark: null, endVerse, last };
  }
  const start = chapter === segment.chapterStart ? (segment.verseStart ?? 1) : 1;
  return { mark: { start, end: endVerse }, endVerse, last };
}

const KINDS: BadgeKind[] = ['plan_started', 'plan_completed'];

export function badgesParam(badges: BadgeEarned[]): string | undefined {
  return badges.length > 0 ? badges.map((b) => `${b.kind}:${b.level}`).join(',') : undefined;
}

export function parseBadgesParam(value: string | string[] | undefined): BadgeEarned[] {
  if (typeof value !== 'string') return [];
  return value.split(',').flatMap((item) => {
    const [kind, level] = item.split(':');
    const found = KINDS.find((k) => k === kind);
    const n = Number(level);
    return found && Number.isInteger(n) && n > 0 ? [{ kind: found, level: n }] : [];
  });
}
