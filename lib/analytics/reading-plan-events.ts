import { analytics } from './analytics';
import {
  AnalyticsEvent,
  type ReadingPlanCaughtUpProperties,
  type ReadingPlanCompletedProperties,
  type ReadingPlanDayCompletedProperties,
  type ReadingPlanReminderOpenedProperties,
  type ReadingPlanReminderSetProperties,
  type ReadingPlanSegmentCompletedProperties,
  type ReadingPlanStartedProperties,
  type ReadingPlanStoppedProperties,
  type ReadingPlanViewedProperties,
} from './types';

export function trackReadingPlanViewed(props: ReadingPlanViewedProperties): void {
  analytics.track(AnalyticsEvent.READING_PLAN_VIEWED, props);
}

export function trackReadingPlanStarted(props: ReadingPlanStartedProperties): void {
  analytics.track(AnalyticsEvent.READING_PLAN_STARTED, props);
}

export function trackReadingPlanSegmentCompleted(props: ReadingPlanSegmentCompletedProperties): void {
  analytics.track(AnalyticsEvent.READING_PLAN_SEGMENT_COMPLETED, props);
}

export function trackReadingPlanDayCompleted(props: ReadingPlanDayCompletedProperties): void {
  analytics.track(AnalyticsEvent.READING_PLAN_DAY_COMPLETED, props);
}

export function trackReadingPlanCompleted(props: ReadingPlanCompletedProperties): void {
  analytics.track(AnalyticsEvent.READING_PLAN_COMPLETED, props);
}

export function trackReadingPlanStopped(props: ReadingPlanStoppedProperties): void {
  analytics.track(AnalyticsEvent.READING_PLAN_STOPPED, props);
}

export function trackReadingPlanCaughtUp(props: ReadingPlanCaughtUpProperties): void {
  analytics.track(AnalyticsEvent.READING_PLAN_CAUGHT_UP, props);
}

export function trackReadingPlanReminderSet(props: ReadingPlanReminderSetProperties): void {
  analytics.track(AnalyticsEvent.READING_PLAN_REMINDER_SET, props);
}

export function trackReadingPlanReminderPermissionDenied(): void {
  analytics.track(AnalyticsEvent.READING_PLAN_REMINDER_PERMISSION_DENIED, {});
}

export function trackReadingPlanReminderOpened(props: ReadingPlanReminderOpenedProperties): void {
  analytics.track(AnalyticsEvent.READING_PLAN_REMINDER_OPENED, props);
}

export function trackReadingPlanTick(
  tick: {
    slug: string;
    day: number;
    position: number;
    how: ReadingPlanSegmentCompletedProperties['how'];
    date: string;
    today: string;
  },
  result: { dayCompleted: boolean; planCompleted: boolean }
): void {
  trackReadingPlanSegmentCompleted({
    slug: tick.slug,
    day: tick.day,
    position: tick.position,
    how: tick.how,
  });
  if (result.dayCompleted) {
    trackReadingPlanDayCompleted({
      slug: tick.slug,
      day: tick.day,
      late: tick.date < tick.today,
      ahead: tick.date > tick.today,
    });
  }
  if (result.planCompleted) trackReadingPlanCompleted({ slug: tick.slug });
}
