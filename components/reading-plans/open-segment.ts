import { router } from 'expo-router';
import type { PlanSegment } from '@/lib/reading-plans/types';

export function openPlanSegment(
  subscriptionId: string,
  dayNumber: number,
  segment: PlanSegment,
  { replace = false }: { replace?: boolean } = {}
) {
  const navigate = replace ? router.replace : router.push;
  const plan = { plan: subscriptionId, day: String(dayNumber) };
  if (segment.kind === 'devotional') {
    navigate({ pathname: '/plans/devotional', params: { ...plan, seg: String(segment.position) } });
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
  navigate({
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
