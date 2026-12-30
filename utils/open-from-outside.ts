import { type Href, router } from 'expo-router';
import { DeviceEventEmitter } from 'react-native';

/** Sent to what is drawn over every screen, which no change of screen takes away */
export const OPENED_FROM_OUTSIDE = 'opened-from-outside';

/**
 * Opens the screen of a link or of a tapped notification as if it had started the app: alone, with
 * only its section's first screen under it. What was open goes away, with the sheets over it.
 *
 * The router has no reset for an address. The calls below run as one change, so the start screen
 * is never drawn: it only makes the root stack the one that `dismissAll` empties and the last
 * `replace` fills.
 */
export function openFromOutside(route: string) {
  DeviceEventEmitter.emit(OPENED_FROM_OUTSIDE);
  router.replace('/');
  router.dismissAll();
  router.replace('/');
  router.replace(route as Href, { withAnchor: true });
}

/** Opens a screen whose own back button does nothing with no screen under it */
export function openOverBible(route: string) {
  openFromOutside('/bible/1/1');
  router.push(route as Href);
}

/** A link that started the app: the router has usually opened its screen already, and it is kept */
export function openAtLaunch(route: string) {
  router.dismissTo(route as Href, { withAnchor: true });
}
