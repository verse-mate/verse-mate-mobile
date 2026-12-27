import AsyncStorage from '@react-native-async-storage/async-storage';
import { renderHook, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { HttpResponse, http } from 'msw';
import { usePushNotifications } from '@/hooks/use-push-notifications';
import { analytics } from '@/lib/analytics/analytics';
import {
  MOCK_ACCOUNT,
  openMockRun,
  resetMockReadingPlans,
} from '../mocks/handlers/reading-plans.handlers';
import { mockNotifications, phoneHandlers, resetMockPhone } from '../mocks/phone';
import { server } from '../mocks/server';

jest.mock('expo-notifications', () => jest.requireActual('../mocks/phone').mockNotifications);
jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn() } }));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'user-1' } }) }));
jest.mock('@/lib/analytics/analytics', () => ({ analytics: { track: jest.fn() } }));

const lastTap = jest.spyOn(mockNotifications, 'useLastNotificationResponse');

let taps = 0;

function tap(data: Record<string, unknown>) {
  taps += 1;
  const response = {
    actionIdentifier: mockNotifications.DEFAULT_ACTION_IDENTIFIER,
    notification: { request: { identifier: `tap-${taps}`, content: { data } } },
  };
  lastTap.mockReturnValue(response);
  renderHook(() => usePushNotifications());
}

const wentTo = async () => {
  await waitFor(() => expect(router.push).toHaveBeenCalledTimes(1));
  expect(router.replace).not.toHaveBeenCalled();
  return jest.mocked(router.push).mock.calls[0][0];
};

const notice = (subscriptionId: string, dayNumber?: number) => ({
  type: 'friends_activity',
  subscriptionId,
  slug: 'gospels-in-30-days',
  ...(dayNumber && { dayNumber }),
});

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  resetMockReadingPlans();
  resetMockPhone({ permission: 'granted' });
  server.use(...phoneHandlers);
});

describe('a tap on a notice about a friend', () => {
  const openRun = () => openMockRun(MOCK_ACCOUNT, 'gospels-in-30-days', '2026-12-06').run;

  it('opens the reader’s plan on the day it is about, and is no reminder', async () => {
    const { subscriptionId } = openRun();
    tap(notice(subscriptionId, 3));
    expect(await wentTo()).toBe(`/plans/run/${subscriptionId}?day=3`);
    expect(analytics.track).not.toHaveBeenCalled();
  });

  it('opens the plan on its own day when a friend joined', async () => {
    const { subscriptionId } = openRun();
    tap(notice(subscriptionId));
    expect(await wentTo()).toBe(`/plans/run/${subscriptionId}`);
  });

  it('opens My Plans, and says why, when the plan is no longer followed', async () => {
    tap(notice('00000000-0000-4000-8000-000000000099', 3));
    expect(await wentTo()).toBe('/plans?notice=not-followed');
  });

  it('opens Reading Plans when nobody is signed in', async () => {
    const { subscriptionId } = openRun();
    server.use(
      http.get('http://localhost:4000/reading-plans/me/:id', () =>
        HttpResponse.json({ error: 'UNAUTHORIZED', message: '' }, { status: 401 })
      )
    );
    tap(notice(subscriptionId, 3));
    expect(await wentTo()).toBe('/plans');
  });

  it('opens Reading Plans when the notice names no plan', async () => {
    tap({ type: 'friends_activity' });
    expect(await wentTo()).toBe('/plans');
  });
});
