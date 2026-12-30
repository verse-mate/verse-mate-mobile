import AsyncStorage from '@react-native-async-storage/async-storage';
import { waitFor } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { mockNotifications, mockPhone, phoneHandlers, resetMockPhone } from '@/__tests__/mocks/phone';
import { server } from '@/__tests__/mocks/server';
import {
  loadFriendsActivity,
  meetFriendsActivity,
  turnFriendsActivityOff,
  turnFriendsActivityOn,
} from './friends-activity';
import {
  disableDailyVerseNotifications,
  enableDailyVerseNotifications,
  maybeRegisterOnLogin,
  unregisterPushOnLogout,
} from './push-registration';

jest.mock('expo-notifications', () => jest.requireActual('@/__tests__/mocks/phone').mockNotifications);
jest.mock('@/lib/analytics/analytics', () => ({ analytics: { track: jest.fn() } }));

const ANA = 'ana';
const BRUNO = 'bruno';
const shownTo = async (account: string) => (await loadFriendsActivity(account)).on;

beforeEach(async () => {
  await AsyncStorage.clear();
  resetMockPhone({ permission: 'granted' });
  server.use(...phoneHandlers);
});

describe('Friends’ Activity beside the verse of the day', () => {
  it.each([
    [true, true, { dailyVerse: true, friendsActivity: true }],
    [true, false, { dailyVerse: true, friendsActivity: false }],
    [false, true, { dailyVerse: false, friendsActivity: true }],
    [false, false, null],
  ])('with the verse %s and friends %s, the phone gets only what is on', async (verse, friends, sends) => {
    await (verse ? enableDailyVerseNotifications : disableDailyVerseNotifications)(ANA);
    await (friends ? turnFriendsActivityOn : turnFriendsActivityOff)(ANA);
    expect(mockPhone.sends).toEqual(sends);

    mockPhone.sends = null;
    await maybeRegisterOnLogin(ANA);
    expect(mockPhone.sends).toEqual(sends);
  });

  it('leaves each as it was when the other is turned off', async () => {
    await enableDailyVerseNotifications(ANA);
    await turnFriendsActivityOn(ANA);
    await turnFriendsActivityOff(ANA);
    expect(mockPhone.sends).toEqual({ dailyVerse: true, friendsActivity: false });

    await turnFriendsActivityOn(ANA);
    await disableDailyVerseNotifications(ANA);
    expect(mockPhone.sends).toEqual({ dailyVerse: false, friendsActivity: true });
    expect(await shownTo(ANA)).toBe(true);
  });

  it('brings no verse to a phone that allows notifications only now, for the friends', async () => {
    resetMockPhone({ permission: 'denied' });
    await maybeRegisterOnLogin(ANA);
    expect(await turnFriendsActivityOn(ANA)).toBe('not-allowed');

    mockPhone.permission = 'granted';
    expect(await turnFriendsActivityOn(ANA, { justAllowed: true })).toBe('on');
    expect(mockPhone.sends).toEqual({ dailyVerse: false, friendsActivity: true });
  });

  it('keeps the verse of a reader who had it before turning notifications off on the phone', async () => {
    await maybeRegisterOnLogin(ANA);
    mockPhone.permission = 'denied';
    await turnFriendsActivityOn(ANA);
    mockPhone.permission = 'granted';
    await turnFriendsActivityOn(ANA, { justAllowed: true });
    expect(mockPhone.sends).toEqual({ dailyVerse: true, friendsActivity: true });
  });
});

describe('the first time in a shared plan', () => {
  it('is on by itself where the phone allows notifications, also before anyone joins', async () => {
    expect(await meetFriendsActivity(ANA, { withOthers: false })).toBeNull();
    expect(await shownTo(ANA)).toBe(true);
    expect(mockPhone.sends).toMatchObject({ friendsActivity: true });
  });

  it('never undoes the reader’s own choice', async () => {
    await meetFriendsActivity(ANA, { withOthers: true });
    await turnFriendsActivityOff(ANA);
    expect(await meetFriendsActivity(ANA, { withOthers: true })).toBeNull();
    expect(await shownTo(ANA)).toBe(false);
  });

  it('waits for somebody else to offer it where the phone does not, and offers it once', async () => {
    resetMockPhone({ permission: 'denied' });
    expect(await meetFriendsActivity(ANA, { withOthers: false })).toBeNull();
    expect(await meetFriendsActivity(ANA, { withOthers: true })).toBe('offer');
    expect(await meetFriendsActivity(ANA, { withOthers: true })).toBeNull();

    mockPhone.permission = 'granted';
    expect(await meetFriendsActivity(ANA, { withOthers: true })).toBeNull();
    expect(await shownTo(ANA)).toBe(false);
  });

  it('tries again next time when the server could not be told', async () => {
    mockPhone.serverDown = true;
    await meetFriendsActivity(ANA, { withOthers: true });
    expect(await shownTo(ANA)).toBe(false);

    mockPhone.serverDown = false;
    await meetFriendsActivity(ANA, { withOthers: true });
    expect(await shownTo(ANA)).toBe(true);
  });
});

describe('Friends’ Activity of one reader on one phone', () => {
  it('stops at the sign-out, and comes back when the same reader signs in', async () => {
    await turnFriendsActivityOn(ANA);
    await unregisterPushOnLogout();
    expect(mockPhone.sends).toBeNull();

    await maybeRegisterOnLogin(BRUNO);
    expect(mockPhone.sends).toMatchObject({ friendsActivity: false });

    await maybeRegisterOnLogin(ANA);
    expect(mockPhone.sends).toMatchObject({ friendsActivity: true });
  });

  it('does nothing with a choice that still waited its turn at the sign-out', async () => {
    const askForToken = jest
      .spyOn(mockNotifications, 'getExpoPushTokenAsync')
      .mockReturnValueOnce(new Promise(() => {}));
    const choosing = [turnFriendsActivityOn(ANA), turnFriendsActivityOn(ANA)];
    await waitFor(() => expect(askForToken).toHaveBeenCalled());
    await unregisterPushOnLogout();
    expect(await Promise.all(choosing)).toEqual(['failed', 'failed']);
    expect(mockPhone.sends).toBeNull();
    expect(await shownTo(ANA)).toBe(false);
  });

  it('stays as it was when the server cannot be told', async () => {
    await turnFriendsActivityOn(ANA);
    mockPhone.serverDown = true;
    expect(await turnFriendsActivityOff(ANA)).toBe('failed');
    expect(await shownTo(ANA)).toBe(true);
    expect(await turnFriendsActivityOn(BRUNO)).toBe('failed');
    expect(await shownTo(BRUNO)).toBe(false);
  });

  it('is shown off while the phone does not allow it, and is not forgotten', async () => {
    await turnFriendsActivityOn(ANA);
    mockPhone.permission = 'denied';
    expect(await loadFriendsActivity(ANA)).toEqual({ on: false, notAllowed: true });
    mockPhone.permission = 'granted';
    expect(await loadFriendsActivity(ANA)).toEqual({ on: true, notAllowed: false });
  });
});

it('keeps what the reader chose when a turn-on from before it fails late', async () => {
  let fail = () => {};
  jest.spyOn(mockNotifications, 'getExpoPushTokenAsync').mockReturnValueOnce(
    new Promise((_, reject) => {
      fail = () => reject(new Error('no token'));
    }),
  );
  const meeting = meetFriendsActivity(ANA, { withOthers: true });
  await new Promise((resolve) => setTimeout(resolve, 20));
  const turningOff = turnFriendsActivityOff(ANA);
  await new Promise((resolve) => setTimeout(resolve, 20));
  fail();
  await meeting;

  expect(await turningOff).toBe('off');
  await meetFriendsActivity(ANA, { withOthers: true });
  expect(await shownTo(ANA)).toBe(false);
});

it('has an Android channel of its own, with the name the server sends to', async () => {
  const android = jest.replaceProperty(Platform, 'OS', 'android');
  const channel = jest.spyOn(mockNotifications, 'setNotificationChannelAsync');
  await turnFriendsActivityOn(ANA);
  android.restore();
  expect(channel).toHaveBeenCalledWith('friends-activity', expect.anything());
});
