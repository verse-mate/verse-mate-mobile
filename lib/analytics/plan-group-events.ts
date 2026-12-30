import { analytics } from './analytics';
import {
  AnalyticsEvent,
  type PlanGroupJoinedProperties,
  type PlanGroupLeftProperties,
  type PlanGroupStartedProperties,
  type PlanInvitationOpenedProperties,
  type PlanInvitationSentProperties,
} from './types';

export function trackPlanGroupStarted(props: PlanGroupStartedProperties): void {
  analytics.track(AnalyticsEvent.PLAN_GROUP_STARTED, props);
}

export function trackPlanInvitationSent(props: PlanInvitationSentProperties): void {
  analytics.track(AnalyticsEvent.PLAN_INVITATION_SENT, props);
}

export function trackPlanInvitationOpened(props: PlanInvitationOpenedProperties): void {
  analytics.track(AnalyticsEvent.PLAN_INVITATION_OPENED, props);
}

export function trackPlanGroupJoined(props: PlanGroupJoinedProperties): void {
  analytics.track(AnalyticsEvent.PLAN_GROUP_JOINED, props);
}

export function trackPlanGroupLeft(props: PlanGroupLeftProperties): void {
  analytics.track(AnalyticsEvent.PLAN_GROUP_LEFT, props);
}
