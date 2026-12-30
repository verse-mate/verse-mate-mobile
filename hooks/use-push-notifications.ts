/**
 * Push notifications wiring (GH-281). Mount once, high in the tree.
 *
 * - Sets the foreground presentation handler.
 * - Registers the device token on login (no prompt — only when opted-in +
 *   permission already granted; the prompt lives in Settings), and again on the
 *   way back to the app when the backend could not be told.
 * - Routes notification taps to the reader, covering the cold-start case via
 *   `useLastNotificationResponse()` (fires for the launch tap too).
 */
import * as Notifications from 'expo-notifications';
import { useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import { useAuth } from '@/contexts/AuthContext';
import { analytics } from '@/lib/analytics';
import { AnalyticsEvent } from '@/lib/analytics/types';
import { friendNoticeRoute, isFriendNotice } from '@/lib/notifications/friend-notices';
import {
  NOTIFICATION_FALLBACK_ROUTE,
  resolveNotificationRoute,
} from '@/lib/notifications/notification-routing';
import {
  planReminderData,
  planReminderFallbackRoute,
  routeForPlanReminder,
} from '@/lib/notifications/plan-reminders';
import { maybeRegisterOnLogin } from '@/lib/notifications/push-registration';
import { openFromOutside } from '@/utils/open-from-outside';

// Foreground presentation (SDK 52+ keys). Show the daily verse even when the
// app is open; badges are not used.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export function usePushNotifications(): void {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const lastResponse = Notifications.useLastNotificationResponse();
  const handledIdRef = useRef<string | null>(null);

  // Register once per login (see maybeRegisterOnLogin for the opt-in gate).
  useEffect(() => {
    if (Platform.OS === 'web' || !userId) return;
    let settled = false;
    const register = async () => {
      if (settled) return;
      settled = true;
      settled = await maybeRegisterOnLogin(userId);
    };
    void register();
    const comingBack = AppState.addEventListener('change', (state) => {
      if (state === 'active') void register();
    });
    return () => comingBack.remove();
  }, [userId]);

  // Route a notification tap (also fires for the app-was-killed launch tap).
  useEffect(() => {
    if (!lastResponse) return;
    if (lastResponse.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) {
      return;
    }
    const id = lastResponse.notification.request.identifier;
    if (handledIdRef.current === id) return;
    handledIdRef.current = id;

    const content = lastResponse.notification.request.content.data;
    if (isFriendNotice(content)) {
      Notifications.clearLastNotificationResponse();
      void friendNoticeRoute(content).then(openFromOutside);
      return;
    }

    const reminder = planReminderData(content);
    if (reminder) {
      Notifications.clearLastNotificationResponse();
      // The plan's own screen answers for a run that is gone, so the tap never waits for the server
      openFromOutside(planReminderFallbackRoute(reminder.subscriptionId));
      void routeForPlanReminder(reminder).catch(() => {});
      return;
    }

    const data = content as {
      deepLink?: unknown;
      type?: unknown;
    };
    const deepLink = typeof data?.deepLink === 'string' ? data.deepLink : null;
    const resolved = deepLink ? resolveNotificationRoute(deepLink) : null;

    if (resolved) {
      analytics.track(AnalyticsEvent.NOTIFICATION_TAPPED, {
        bookId: resolved.bookId,
        chapterNumber: resolved.chapterNumber,
        verseStart: resolved.verseStart,
        verseEnd: resolved.verseEnd,
        type: typeof data?.type === 'string' ? data.type : 'unknown',
      });
      openFromOutside(resolved.route);
    } else {
      openFromOutside(NOTIFICATION_FALLBACK_ROUTE);
    }

    Notifications.clearLastNotificationResponse();
  }, [lastResponse]);
}
