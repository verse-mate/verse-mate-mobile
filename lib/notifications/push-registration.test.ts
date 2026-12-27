/**
 * GH-281 (T-605 / R-002) — push-registration lifecycle gating.
 *
 * Guards the R-001 fix (opted-in users get prompted once on login so the
 * default-ON opt-in actually delivers) and the D-15 logout-unregister, on a
 * made-up phone and backend. The verse beside friends' activity is in
 * friends-activity.test.ts.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { waitFor } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { mockNotifications, mockPhone, phoneHandlers, resetMockPhone } from '@/__tests__/mocks/phone';
import { server } from '@/__tests__/mocks/server';
import {
  disableDailyVerseNotifications,
  maybeRegisterOnLogin,
  registerThisPhone,
  stopFriendsNoticesOf,
  TOKEN_LIMIT_MS,
  unregisterPushOnLogout,
} from './push-registration';
import { setFriendsActivityChoice } from './push-token-storage';

jest.mock('expo-notifications', () => jest.requireActual('@/__tests__/mocks/phone').mockNotifications);
jest.mock('@/lib/analytics/analytics', () => ({ analytics: { track: jest.fn() } }));

const READER = 'reader';
const stopTakingPushes = jest.spyOn(mockNotifications, 'unregisterForNotificationsAsync');
const registerAtEveryStart = jest.spyOn(mockNotifications, 'setAutoServerRegistrationEnabledAsync');
const askForToken = jest.spyOn(mockNotifications, 'getExpoPushTokenAsync');
const appleNeverAnswers = () => askForToken.mockReturnValueOnce(new Promise(() => {}));

beforeEach(async () => {
  await AsyncStorage.clear();
  resetMockPhone();
  stopTakingPushes.mockClear();
  registerAtEveryStart.mockClear();
  askForToken.mockClear();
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
    expect(registerAtEveryStart).toHaveBeenCalledWith(false);
    expect(registerAtEveryStart.mock.invocationCallOrder[0]).toBeLessThan(
      stopTakingPushes.mock.invocationCallOrder[0],
    );
  });

  it('does not wait for a token the phone is still asking for', async () => {
    resetMockPhone({ permission: 'granted' });
    appleNeverAnswers();
    const registering = [registerThisPhone(READER), registerThisPhone(READER)];
    await waitFor(() => expect(askForToken).toHaveBeenCalled());
    await unregisterPushOnLogout();
    expect(await Promise.all(registering)).toEqual([false, false]);
    expect(mockPhone.sends).toBeNull();

    expect(await registerThisPhone(READER)).toBe(true);
    expect(mockPhone.sends).toMatchObject({ dailyVerse: true });
  });

  it('asks for no token when it comes while the phone is still getting ready', async () => {
    resetMockPhone({ permission: 'granted' });
    await setFriendsActivityChoice(READER, 'on');
    const android = jest.replaceProperty(Platform, 'OS', 'android');
    let ready = () => {};
    const makeChannel = jest
      .spyOn(mockNotifications, 'setNotificationChannelAsync')
      .mockReturnValueOnce(
        new Promise((resolve) => {
          ready = () => resolve(null);
        }),
      );
    const registering = registerThisPhone(READER);
    await waitFor(() => expect(makeChannel).toHaveBeenCalled());
    const signingOut = unregisterPushOnLogout();
    ready();
    await signingOut;
    android.restore();
    expect(await registering).toBe(false);
    expect(askForToken).not.toHaveBeenCalled();
  });

  it('no-ops when there is no stored token', async () => {
    await unregisterPushOnLogout();
    expect(stopTakingPushes).not.toHaveBeenCalled();
  });
});

it('gives up on a token that never comes, so that what is chosen next is not held up', async () => {
  jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
  resetMockPhone({ permission: 'granted' });
  appleNeverAnswers();
  const registering = registerThisPhone(READER);
  const next = registerThisPhone(READER);
  await jest.advanceTimersByTimeAsync(TOKEN_LIMIT_MS);
  jest.useRealTimers();
  expect(await registering).toBe(false);
  expect(await next).toBe(true);
});

describe('a session that ended on its own', () => {
  it('does nothing with what still waited its turn', async () => {
    resetMockPhone({ permission: 'granted' });
    await setFriendsActivityChoice(READER, 'on');
    appleNeverAnswers();
    const registering = [registerThisPhone(READER), registerThisPhone(READER)];
    await waitFor(() => expect(askForToken).toHaveBeenCalled());
    await stopFriendsNoticesOf(READER);
    expect(await Promise.all(registering)).toEqual([false, false]);
    expect(askForToken).toHaveBeenCalledTimes(1);
  });

  it('stops the pushes of a phone that told of friends', async () => {
    await setFriendsActivityChoice(READER, 'on');
    await stopFriendsNoticesOf(READER);
    expect(stopTakingPushes).toHaveBeenCalledTimes(1);
  });

  it('leaves the verse of the day to a phone that did not', async () => {
    await setFriendsActivityChoice(READER, 'off');
    await stopFriendsNoticesOf(READER);
    expect(stopTakingPushes).not.toHaveBeenCalled();
  });
});
