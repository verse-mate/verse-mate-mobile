/** The invitations opened on this device, so that each is counted once */

import AsyncStorage from '@react-native-async-storage/async-storage';

const OPENED = 'plan_invitations_opened';
const KEPT = 50;

/** The invitation page of the site counts an opening itself, and marks the way on to the app */
const FROM_THE_PAGE = /\/join\/([A-Za-z0-9]+)\?(?:[^#]*&)?via=page(?:[&#]|$)/;

let last: Promise<unknown> = Promise.resolve();

/** Answers whether this is the first time. One at a time, or two at once would both be the first */
export function openedForTheFirstTime(code: string): Promise<boolean> {
  const answer = last.then(async () => {
    const codes: string[] = JSON.parse((await AsyncStorage.getItem(OPENED)) ?? '[]');
    if (codes.includes(code)) return false;
    await AsyncStorage.setItem(OPENED, JSON.stringify([...codes, code].slice(-KEPT)));
    return true;
  });
  last = answer.catch(() => {});
  return answer.catch(() => false);
}

export function noteReadOnThePage(url: string): void {
  const code = FROM_THE_PAGE.exec(url)?.[1];
  if (code) void openedForTheFirstTime(code);
}
