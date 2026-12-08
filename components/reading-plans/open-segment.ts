import { router } from 'expo-router';
import type { PlanSegment } from '@/lib/reading-plans/types';

export function openPlanSegment(subscriptionId: string, dayNumber: number, segment: PlanSegment) {
  const plan = { plan: subscriptionId, day: String(dayNumber) };
  if (segment.kind === 'devotional') {
    router.push({ pathname: '/plans/devotional', params: plan });
    return;
  }
  const range =
    segment.verseStart !== null
      ? {
          verse: String(segment.verseStart),
          ...(segment.verseEnd !== null && segment.chapterEnd === segment.chapterStart
            ? { endVerse: String(segment.verseEnd) }
            : {}),
        }
      : {};
  router.push({
    pathname: '/bible/[bookId]/[chapterNumber]',
    params: {
      bookId: String(segment.bookId),
      chapterNumber: String(segment.chapterStart),
      ...plan,
      seg: String(segment.position),
      ...range,
    },
  });
}
