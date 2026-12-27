/**
 * Whether this phone tells the reader what friends do in the plans they share: one choice for all
 * shared plans, kept for each account, apart from the verse of the day and the plan reminders.
 */

import * as Notifications from 'expo-notifications';
import { oneAtATime } from '@/utils/one-at-a-time';
import { isGranted, requestNotificationPermission } from './notification-permission';
import { keepDailyVerseAsItIs, registerThisPhone, thisSession } from './push-registration';
import {
  type FriendsActivityChoice,
  friendsActivityChoiceOf,
  setFriendsActivityChoice,
} from './push-token-storage';

const phoneAllows = async () => isGranted(await Notifications.getPermissionsAsync());

export type FriendsActivity = {
  on: boolean;
  /** The reader wants it, and turned VerseMate's notifications off on the phone */
  notAllowed: boolean;
};

export async function loadFriendsActivity(account: string): Promise<FriendsActivity> {
  const wanted = (await friendsActivityChoiceOf(account)) === 'on';
  const on = wanted && (await phoneAllows());
  return { on, notAllowed: wanted && !on };
}

const inTurn = oneAtATime();

/** Back to what it was when the server cannot be told, so the switch never says what is not so */
function choose(account: string, choice: FriendsActivityChoice): Promise<boolean> {
  const goesOn = thisSession();
  return inTurn(async () => {
    const before = await friendsActivityChoiceOf(account);
    await setFriendsActivityChoice(account, choice);
    if (await registerThisPhone(account, goesOn)) return true;
    await setFriendsActivityChoice(account, before);
    return false;
  });
}

/** False once the phone does not ask any more: then only its settings can allow notifications */
export async function phoneMayAllow(): Promise<boolean> {
  const permission = await Notifications.getPermissionsAsync();
  return isGranted(permission) || permission.canAskAgain;
}

export async function turnFriendsActivityOn(
  account: string,
  { justAllowed = false } = {}
): Promise<'on' | 'not-allowed' | 'failed'> {
  const allowed = await phoneAllows();
  if (!allowed && !(await requestNotificationPermission())) {
    if ((await friendsActivityChoiceOf(account)) === null)
      await setFriendsActivityChoice(account, 'off');
    return 'not-allowed';
  }
  if (!allowed || justAllowed) await keepDailyVerseAsItIs();
  return (await choose(account, 'on')) ? 'on' : 'failed';
}

export async function turnFriendsActivityOff(account: string): Promise<'off' | 'failed'> {
  return (await choose(account, 'off')) ? 'off' : 'failed';
}

/**
 * The first time the reader is in a shared plan. A phone that already allows notifications gets
 * these too, before anyone joins, so that the first friend to join is told. Any other phone gets
 * one offer, once somebody else is in the plan: until it is accepted the choice is off.
 */
export async function meetFriendsActivity(
  account: string,
  { withOthers }: { withOthers: boolean }
): Promise<'offer' | null> {
  if ((await friendsActivityChoiceOf(account)) !== null) return null;
  if (await phoneAllows()) {
    await choose(account, 'on');
    return null;
  }
  if (!withOthers) return null;
  await setFriendsActivityChoice(account, 'off');
  return 'offer';
}
