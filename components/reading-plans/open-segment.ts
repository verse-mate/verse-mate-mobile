import { router } from 'expo-router';
import type { PlanSegment } from '@/lib/reading-plans/types';

export function returnToPlanDay(
  subscriptionId: string,
  day: string | undefined,
  moment: { done?: 'day' | 'plan'; earned?: string } = {}
) {
  router.dismissTo(
    {
      pathname: '/plans/run/[subscriptionId]',
      params: {
        subscriptionId,
        ...(day ? { day } : {}),
        ...(moment.done ? { done: moment.done } : {}),
        ...(moment.earned ? { earned: moment.earned } : {}),
      },
    },
    { withAnchor: true }
  );
}

export function openPlanSegment(
  subscriptionId: string,
  dayNumber: number,
  segment: PlanSegment,
  { fromReading = false }: { fromReading?: boolean } = {}
) {
  if (fromReading) returnToPlanDay(subscriptionId, String(dayNumber));
  const plan = { plan: subscriptionId, day: String(dayNumber) };
  if (segment.kind === 'devotional') {
    router.push({
      pathname: '/plans/devotional',
      params: { ...plan, seg: String(segment.position) },
    });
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
