import {
  continueDayAfter,
  passageInChapter,
  streakWithToday,
} from '@/components/reading-plans/plan-flow';
import type { PlanSegment, Run } from '@/lib/reading-plans/types';

function runWith(complete: number[], total = 30): Pick<Run, 'days'> {
  return {
    days: Array.from({ length: total }, (_, i) => ({
      dayNumber: i + 1,
      date: '2026-12-01',
      title: `Day ${i + 1}`,
      complete: complete.includes(i + 1),
      ticked: [],
    })),
  };
}

const range = (n: number, from = 1) => Array.from({ length: n }, (_, i) => i + from);

function passage(
  chapterStart: number,
  verseStart: number | null,
  chapterEnd: number,
  verseEnd: number | null
): Extract<PlanSegment, { kind: 'passage' }> {
  return {
    position: 1,
    kind: 'passage',
    label: 'Genesis',
    bookId: 1,
    bookName: 'Genesis',
    chapterStart,
    verseStart,
    chapterEnd,
    verseEnd,
  };
}

describe('Continue after a day is complete', () => {
  it('goes to the next day even when it is dated tomorrow', () => {
    expect(continueDayAfter(runWith([1]), 1)).toBe(2);
  });

  it('skips the later days that are already complete', () => {
    expect(continueDayAfter(runWith([1, 2, 3, 4]), 2)).toBe(5);
  });

  it('goes back to the earliest incomplete day when no later one is open', () => {
    expect(continueDayAfter(runWith(range(29, 2)), 30)).toBe(1);
  });

  it('has nowhere to go once every day is complete', () => {
    expect(continueDayAfter(runWith(range(30)), 30)).toBeNull();
  });
});

describe('a passage in the chapter the reader shows', () => {
  it('marks a verse range inside one chapter and ends at its last verse', () => {
    expect(passageInChapter(passage(1, 1, 1, 13), 1, 1)).toEqual({
      mark: { start: 1, end: 13 },
      endVerse: 13,
      last: true,
    });
  });

  it('marks to the end of the first chapter and from verse 1 of the next for a range across chapters', () => {
    const segment = passage(1, 24, 2, 3);
    expect(passageInChapter(segment, 1, 1)).toEqual({
      mark: { start: 24, end: null },
      endVerse: null,
      last: false,
    });
    expect(passageInChapter(segment, 1, 2)).toEqual({
      mark: { start: 1, end: 3 },
      endVerse: 3,
      last: true,
    });
  });

  it('marks nothing for whole chapters and ends on the last chapter of the passage', () => {
    const segment = passage(1, null, 3, null);
    expect(passageInChapter(segment, 1, 2)).toEqual({ mark: null, endVerse: null, last: false });
    expect(passageInChapter(segment, 1, 3)).toEqual({ mark: null, endVerse: null, last: true });
  });

  it('is outside the passage in another chapter or book', () => {
    const segment = passage(1, null, 3, null);
    expect(passageInChapter(segment, 1, 4)).toBeNull();
    expect(passageInChapter(segment, 2, 1)).toBeNull();
  });
});

describe('streakWithToday', () => {
  const week = (todayRead: boolean) => [
    { date: '2026-12-15', read: false },
    { date: '2026-12-16', read: true },
    { date: '2026-12-17', read: todayRead },
  ];

  it('counts today in when the streak was read before today was finished', () => {
    const after = streakWithToday({
      current: 1,
      best: 1,
      today: '2026-12-17',
      lastSeven: week(false),
    });
    expect(after.current).toBe(2);
    expect(after.best).toBe(2);
    expect(after.lastSeven[2]).toEqual({ date: '2026-12-17', read: true });
  });

  it('keeps a longer best streak', () => {
    const after = streakWithToday({
      current: 0,
      best: 9,
      today: '2026-12-17',
      lastSeven: week(false),
    });
    expect(after.current).toBe(1);
    expect(after.best).toBe(9);
  });

  it('changes nothing once the streak already has today', () => {
    const streak = { current: 2, best: 2, today: '2026-12-17', lastSeven: week(true) };
    expect(streakWithToday(streak)).toBe(streak);
  });
});
