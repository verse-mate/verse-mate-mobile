/**
 * GH-281 (T-605 / R-002) — push-registration lifecycle gating.
 *
 * Guards the R-001 fix (opted-in users get prompted once on login so the
 * default-ON opt-in actually delivers) and the D-15 logout-unregister, on a
 * made-up phone and backend. The verse beside friends' activity is in
 * friends-activity.test.ts.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { mockNotifications, mockPhone, phoneHandlers, resetMockPhone } from '@/__tests__/mocks/phone';
import { server } from '@/__tests__/mocks/server';
import {
  disableDailyVerseNotifications,
  maybeRegisterOnLogin,
  unregisterPushOnLogout,
} from './push-registration';

jest.mock('expo-notifications', () => jest.requireActual('@/__tests__/mocks/phone').mockNotifications);
jest.mock('@/lib/analytics/analytics', () => ({ analytics: { track: jest.fn() } }));

const READER = 'reader';
const stopTakingPushes = jest.spyOn(mockNotifications, 'unregisterForNotificationsAsync');

beforeEach(async () => {
  await AsyncStorage.clear();
  resetMockPhone();
  stopTakingPushes.mockClear();
  server.use(...phoneHandlers);
});

describe('maybeRegisterOnLogin', () => {
  it('does nothing when the user has opted out', async () => {
    await disableDailyVerseNotifications(READER);
    await maybeRegisterOnLogin(READER);
    expect(mockPhone).toMatchObject({ timesAsked: 0, sends: null });
  });

  it('registers without prompting when permission is already granted', async () => {
    resetMockPhone({ permission: 'granted' });
    await maybeRegisterOnLogin(READER);
    expect(mockPhone).toMatchObject({ timesAsked: 0, sends: { dailyVerse: true } });
  });

  it('prompts once when permission is undetermined, then registers if granted (R-001)', async () => {
    await maybeRegisterOnLogin(READER);
    await maybeRegisterOnLogin(READER);
    expect(mockPhone).toMatchObject({ timesAsked: 1, sends: { dailyVerse: true } });
  });

  it('prompts but does not register when the user declines, and never asks again', async () => {
    resetMockPhone({ answer: 'denied' });
    await maybeRegisterOnLogin(READER);
    await maybeRegisterOnLogin(READER);
    expect(mockPhone).toMatchObject({ timesAsked: 1, sends: null });
  });
});

describe('unregisterPushOnLogout (D-15)', () => {
  it('takes the phone off the backend’s list', async () => {
    resetMockPhone({ permission: 'granted' });
    await maybeRegisterOnLogin(READER);
    await unregisterPushOnLogout();
    expect(mockPhone.sends).toBeNull();
    expect(stopTakingPushes).not.toHaveBeenCalled();
  });

  it('has the phone itself stop taking pushes when the backend cannot be told', async () => {
    resetMockPhone({ permission: 'granted' });
    await maybeRegisterOnLogin(READER);
    mockPhone.serverDown = true;
    await unregisterPushOnLogout();
    expect(stopTakingPushes).toHaveBeenCalledTimes(1);
  });

  it('no-ops when there is no stored token', async () => {
    await unregisterPushOnLogout();
    expect(stopTakingPushes).not.toHaveBeenCalled();
  });
});
