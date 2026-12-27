/**
 * A phone and its notifications: whether it allows them, what its owner answers when it asks, and
 * what the server knows of it. A test file mocks `expo-notifications` with `mockNotifications`.
 */

import { HttpResponse, http } from 'msw';

type Answer = 'granted' | 'denied';
type Wishes = { dailyVerse: boolean; friendsActivity: boolean };

const fresh = () => ({
  permission: 'undetermined' as Answer | 'undetermined',
  answer: 'granted' as Answer,
  timesAsked: 0,
  /** What the server sends to this phone, or nothing while it does not know the phone */
  sends: null as Wishes | null,
  serverDown: false,
});

export const mockPhone = fresh();

export const resetMockPhone = (now: Partial<ReturnType<typeof fresh>> = {}) =>
  Object.assign(mockPhone, fresh(), now);

const permission = () => ({
  granted: mockPhone.permission === 'granted',
  status: mockPhone.permission,
  canAskAgain: mockPhone.permission === 'undetermined',
});

export const mockNotifications = {
  __esModule: true,
  DEFAULT_ACTION_IDENTIFIER: 'tapped',
  SchedulableTriggerInputTypes: { DATE: 'date' },
  AndroidImportance: { DEFAULT: 3 },
  IosAuthorizationStatus: { AUTHORIZED: 2, PROVISIONAL: 3, EPHEMERAL: 4 },
  PermissionStatus: { GRANTED: 'granted', DENIED: 'denied', UNDETERMINED: 'undetermined' },
  setNotificationHandler: () => {},
  setNotificationChannelAsync: async () => null,
  getPermissionsAsync: async () => permission(),
  requestPermissionsAsync: async () => {
    if (mockPhone.permission === 'undetermined') {
      mockPhone.timesAsked += 1;
      mockPhone.permission = mockPhone.answer;
    }
    return permission();
  },
  getExpoPushTokenAsync: async () => ({ data: 'ExponentPushToken[phone]' }),
  unregisterForNotificationsAsync: async () => {},
  setAutoServerRegistrationEnabledAsync: async (_enabled: boolean) => {},
  getAllScheduledNotificationsAsync: async () => [],
  getPresentedNotificationsAsync: async () => [],
  cancelScheduledNotificationAsync: async () => {},
  useLastNotificationResponse: (): unknown => null,
  clearLastNotificationResponse: () => {},
};

const DEVICE = 'http://localhost:4000/notifications/device';
const down = () => HttpResponse.json({ error: 'INTERNAL', message: '' }, { status: 500 });

export const phoneHandlers = [
  http.put(DEVICE, async ({ request }) => {
    if (mockPhone.serverDown) return down();
    const { dailyVerse = true, friendsActivity = false } =
      (await request.json()) as Partial<Wishes>;
    mockPhone.sends = { dailyVerse, friendsActivity };
    return HttpResponse.json(true);
  }),
  http.delete(DEVICE, () => {
    if (mockPhone.serverDown) return down();
    mockPhone.sends = null;
    return HttpResponse.json(true);
  }),
];
