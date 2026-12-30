import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BackHandler, Platform } from 'react-native';
import { openPlanSegment, returnToPlanDay } from '@/components/reading-plans/open-segment';
import type { PlanBarProps } from '@/components/reading-plans/plan-bar';
import {
  badgesParam,
  type PassageHere,
  passageInChapter,
} from '@/components/reading-plans/plan-flow';
import type { PullOn } from '@/components/reading-plans/pull-on';
import {
  planActionFailureMessage,
  usePlanDetail,
  usePlanRun,
  useRunRefused,
  useSetSegment,
} from '@/hooks/reading-plans/use-plan-progress';
import { trackReadingPlanTick } from '@/lib/analytics/reading-plan-events';
import { segmentLabel } from '@/lib/reading-plans/segment-label';
import type { PlanSegment, SegmentResult } from '@/lib/reading-plans/types';

export type PlanReadingParams = { plan?: string; day?: string; seg?: string };

export type PlanReading = {
  inPlan: boolean;
  segment: PlanSegment | undefined;
  bar: PlanBarProps | null;
  /** What the bar's gold circle does, named by what it opens; null until the day has loaded */
  onward: PullOn | null;
  tickRead: () => void;
  backToDay: () => void;
};

export function usePlanReading(
  params: PlanReadingParams,
  onFailure: (messageKey: string) => void
): PlanReading {
  const { t } = useTranslation();
  const subscriptionId = params.plan ?? '';
  const linked = subscriptionId.length > 0;
  const { data, error } = usePlanRun(subscriptionId, { enabled: linked });
  // A link to somebody else's run, or opened signed out, is read as a plain chapter
  const refused = useRunRefused(subscriptionId, error);
  const inPlan = linked && !refused;
  const run = refused ? undefined : data;
  const plan = usePlanDetail(inPlan ? (run?.slug ?? '') : '').data;
  const setSegment = useSetSegment();
  const [busy, setBusy] = useState(false);
  const pending = useRef<Promise<SegmentResult | null> | null>(null);
  const completion = useRef<SegmentResult | null>(null);
  const [foundUnread, setFoundUnread] = useState(false);
  const onScreen = useRef(true);

  const dayNumber = Number(params.day);
  const position = Number(params.seg ?? 0);
  const day = plan?.days.find((d) => d.dayNumber === dayNumber);
  const index = day ? day.segments.findIndex((s) => s.position === position) : -1;
  const segment = day && index >= 0 ? day.segments[index] : undefined;
  const progress = run?.days.find((d) => d.dayNumber === dayNumber);
  const tickable = run?.status === 'active' && !!progress && !progress.ticked.includes(position);
  if (tickable && !foundUnread) setFoundUnread(true);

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
      returnToPlanDay(subscriptionId, params.day, { done, earned });
    },
    [subscriptionId, params.day]
  );

  const leave = useCallback(() => backToDay(completion.current), [backToDay]);

  // Android's back is the header arrow: a reading opened by a link has no day under it to go back to
  useFocusEffect(
    useCallback(() => {
      onScreen.current = true;
      const back =
        inPlan && Platform.OS !== 'web'
          ? BackHandler.addEventListener('hardwareBackPress', () => {
              leave();
              return true;
            })
          : undefined;
      return () => {
        onScreen.current = false;
        back?.remove();
      };
    }, [inPlan, leave])
  );

  const advance = useCallback(async () => {
    if (!day || index < 0) return;
    setBusy(true);
    try {
      const result = (await tick()) ?? completion.current;
      // Going on happens once, and never to a reader who left while it was being saved
      if (!onScreen.current) return;
      onScreen.current = false;
      const next = day.segments[index + 1];
      if (next && !result?.dayCompleted && !result?.planCompleted) {
        openPlanSegment(subscriptionId, dayNumber, next, { fromReading: true });
      } else {
        backToDay(result);
      }
    } catch (error) {
      onFailure(planActionFailureMessage('tick', error));
    } finally {
      setBusy(false);
    }
  }, [day, index, tick, subscriptionId, dayNumber, backToDay, onFailure]);

  const finishesDay =
    foundUnread &&
    !!day?.segments.every((s) => s.position === position || progress?.ticked.includes(s.position));
  const next = finishesDay ? undefined : day?.segments[index + 1];
  const label = next
    ? t('reading_plans.bar.nextUp', { reading: segmentLabel(t, next) })
    : finishesDay
      ? t('reading_plans.bar.finishDay', { day: dayNumber })
      : t('reading_plans.bar.backToDay');
  const onward = useMemo(
    () => (segment ? { label, onPull: advance } : null),
    [segment, label, advance]
  );

  const bar: PlanBarProps | null =
    day && segment
      ? {
          label: segmentLabel(t, segment),
          slug: run?.slug,
          position: index + 1,
          total: day.segments.length,
          last: !next,
          otherDay: !!progress && !!run && progress.date !== run.today,
          busy,
          onNext: advance,
          onBack: leave,
        }
      : null;

  return { inPlan, segment, bar, onward, tickRead, backToDay: leave };
}

export function passageHere(
  segment: PlanSegment | undefined,
  bookId: number,
  chapter: number
): PassageHere | null {
  return segment?.kind === 'passage' ? passageInChapter(segment, bookId, chapter) : null;
}
