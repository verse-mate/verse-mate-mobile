import { router } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { openPlanSegment } from '@/components/reading-plans/open-segment';
import type { PlanBarProps } from '@/components/reading-plans/plan-bar';
import {
  badgesParam,
  type PassageHere,
  passageInChapter,
} from '@/components/reading-plans/plan-flow';
import {
  planActionFailureMessage,
  usePlanDetail,
  usePlanRun,
  useSetSegment,
} from '@/hooks/reading-plans/use-plan-progress';
import { trackReadingPlanTick } from '@/lib/analytics/reading-plan-events';
import type { PlanSegment, SegmentResult } from '@/lib/reading-plans/types';

export type PlanReadingParams = { plan?: string; day?: string; seg?: string };

export type PlanReading = {
  inPlan: boolean;
  segment: PlanSegment | undefined;
  bar: PlanBarProps | null;
  tickRead: () => void;
};

export function usePlanReading(
  params: PlanReadingParams,
  onFailure: (messageKey: string) => void
): PlanReading {
  const subscriptionId = params.plan ?? '';
  const inPlan = subscriptionId.length > 0;
  const run = usePlanRun(subscriptionId, { enabled: inPlan }).data;
  const plan = usePlanDetail(inPlan ? (run?.slug ?? '') : '').data;
  const setSegment = useSetSegment();
  const [busy, setBusy] = useState(false);
  const pending = useRef<Promise<SegmentResult | null> | null>(null);
  const completion = useRef<SegmentResult | null>(null);

  const dayNumber = Number(params.day);
  const position = Number(params.seg ?? 0);
  const day = plan?.days.find((d) => d.dayNumber === dayNumber);
  const index = day ? day.segments.findIndex((s) => s.position === position) : -1;
  const segment = day && index >= 0 ? day.segments[index] : undefined;
  const progress = run?.days.find((d) => d.dayNumber === dayNumber);
  const tickable = run?.status === 'active' && !!progress && !progress.ticked.includes(position);

  const { mutateAsync } = setSegment;
  const latest = useRef({
    run,
    progress,
    tickable,
    subscriptionId,
    dayNumber,
    position,
    onFailure,
  });
  latest.current = { run, progress, tickable, subscriptionId, dayNumber, position, onFailure };

  const tick = useCallback((): Promise<SegmentResult | null> => {
    if (pending.current) return pending.current;
    const now = latest.current;
    const { run: current, progress: day } = now;
    if (!current || !day || !now.tickable) return Promise.resolve(null);
    const request = mutateAsync({
      subscriptionId: now.subscriptionId,
      dayNumber: now.dayNumber,
      position: now.position,
      completed: true,
    })
      .then((result) => {
        trackReadingPlanTick(
          {
            slug: current.slug,
            day: now.dayNumber,
            position: now.position,
            how: 'read',
            date: day.date,
            today: current.today,
          },
          result
        );
        if (result.dayCompleted || result.planCompleted) completion.current = result;
        return result;
      })
      .catch((error) => {
        pending.current = null;
        throw error;
      });
    pending.current = request;
    return request;
  }, [mutateAsync]);

  const tickRead = useCallback(() => {
    tick().catch((error) => latest.current.onFailure(planActionFailureMessage('tick', error)));
  }, [tick]);

  const backToDay = useCallback(
    (result: SegmentResult | null) => {
      const done = result?.planCompleted ? 'plan' : result?.dayCompleted ? 'day' : undefined;
      const earned = result ? badgesParam(result.badgesEarned) : undefined;
      router.dismissTo({
        pathname: '/plans/run/[subscriptionId]',
        params: {
          subscriptionId,
          day: String(dayNumber),
          ...(done ? { done } : {}),
          ...(earned ? { earned } : {}),
        },
      });
    },
    [subscriptionId, dayNumber]
  );

  const advance = useCallback(async () => {
    if (!day || index < 0) return;
    setBusy(true);
    try {
      const result = (await tick()) ?? completion.current;
      const next = day.segments[index + 1];
      if (next && !result?.dayCompleted && !result?.planCompleted) {
        openPlanSegment(subscriptionId, dayNumber, next, { replace: true });
      } else {
        backToDay(result);
      }
    } catch (error) {
      onFailure(planActionFailureMessage('tick', error));
    } finally {
      setBusy(false);
    }
  }, [day, index, tick, subscriptionId, dayNumber, backToDay, onFailure]);

  const bar: PlanBarProps | null =
    day && segment
      ? {
          label: segment.label,
          slug: run?.slug,
          position: index + 1,
          total: day.segments.length,
          otherDay: !!progress && !!run && progress.date !== run.today,
          busy,
          onNext: advance,
          onBack: () => backToDay(completion.current),
        }
      : null;

  return { inPlan, segment, bar, tickRead };
}

export function passageHere(
  segment: PlanSegment | undefined,
  bookId: number,
  chapter: number
): PassageHere | null {
  return segment?.kind === 'passage' ? passageInChapter(segment, bookId, chapter) : null;
}
