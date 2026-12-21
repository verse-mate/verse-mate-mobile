/**
 * Back from a Jesus page that was opened from the Search drawer's Jesus tab returns to that
 * drawer: the page under it shows again with the drawer open on the Jesus tab, scrolled to
 * where it was left.
 *
 * The page that goes back asks for it (`request`), the page that comes into view opens its
 * drawer (`useJesusDrawerReturn`), and the drawer picks the Jesus tab (`takeTab`) and the list
 * its place (`takeScroll`). Each step is used once.
 */
import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';

let pending = false;
let openOnJesus = false;
let scrollY = 0;
let restoreY: number | null = null;

export const jesusDrawerReturn = {
  /** The Jesus tab's list reports where it is scrolled to */
  rememberScroll(y: number) {
    scrollY = y;
  },
  /** A page opened from the drawer is going back */
  request() {
    pending = true;
  },
  takeRequest(): boolean {
    const was = pending;
    pending = false;
    if (was) {
      openOnJesus = true;
      restoreY = scrollY;
    }
    return was;
  },
  takeTab(): boolean {
    const was = openOnJesus;
    openOnJesus = false;
    return was;
  },
  takeScroll(): number | null {
    const y = restoreY;
    restoreY = null;
    return y;
  },
};

/**
 * For a page that has the Search drawer: opens it when a page opened from it goes back.
 * Takes the setter of the page's "drawer is open" state.
 */
export function useJesusDrawerReturn(setDrawerOpen: (open: boolean) => void) {
  useFocusEffect(
    useCallback(() => {
      if (jesusDrawerReturn.takeRequest()) setDrawerOpen(true);
    }, [setDrawerOpen])
  );
}
