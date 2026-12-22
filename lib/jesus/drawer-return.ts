/**
 * Back from a Jesus page that was opened from the Search drawer's Jesus tab returns to that
 * drawer: the page under it shows again with the drawer open on the Jesus tab, scrolled to
 * where it was left.
 *
 * The drawer's list marks that it is opening a page (`opening`), and the page the drawer was on
 * remembers itself as it loses focus (`left`). When that page is back in focus, by the header's
 * back, the edge swipe or the Android back button, it opens its drawer (`useJesusDrawerReturn`),
 * and the drawer picks the Jesus tab (`takeTab`) and the list its place (`takeScroll`). The header
 * back can also ask directly (`request`). Each step is used once.
 */
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

let pending = false;
let openingAt: number | null = null;
const OPENING_WINDOW_MS = 1000;
let drawerPage: object | null = null;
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
  /** The drawer's Jesus list is opening a page */
  opening() {
    openingAt = Date.now();
  },
  /** A page with the drawer lost focus; if the drawer opened a page, this is the one to return to */
  left(page: object) {
    const opened = openingAt !== null && Date.now() - openingAt < OPENING_WINDOW_MS;
    openingAt = null;
    if (opened) drawerPage = page;
  },
  takeRequest(page?: object): boolean {
    const was = pending || (page !== undefined && page === drawerPage);
    pending = false;
    if (was) {
      drawerPage = null;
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
  const [page] = useState(() => ({}));
  useFocusEffect(
    useCallback(() => {
      if (jesusDrawerReturn.takeRequest(page)) setDrawerOpen(true);
      return () => jesusDrawerReturn.left(page);
    }, [page, setDrawerOpen])
  );
}
