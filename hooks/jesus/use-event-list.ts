/**
 * Stepping through a Jesus list from one of its events.
 *
 * A list page (a category, Follow His Life, Sermons, a theme, a study, the search results) says
 * which events it shows with `useJesusEventList` and opens them with the function that returns.
 * The event page finds that list with `useListOpenedFrom` and offers the previous and the next
 * event of it.
 */

import { router, useNavigation } from 'expo-router';
import { NavigationRouteContext } from 'expo-router/react-navigation';
import { useCallback, useContext, useEffect, useState } from 'react';
import {
  forgetEventList,
  JESUS_CONTENT_ROUTES,
  type ListedEvent,
  setEventList,
} from '@/lib/jesus/event-lists';

/**
 * The key of the page being drawn. Read from the route context rather than `useRoute`, which
 * throws when a page is drawn outside a navigator; there the page simply has no list.
 */
function useRouteKey(): string {
  return useContext(NavigationRouteContext)?.key ?? '';
}

/**
 * For a list page: files the events it shows, and returns how to open one of them. The event is
 * opened with its place in the list (`at`), since one event can be listed twice.
 */
export function useJesusEventList(
  events: ListedEvent[],
  /** Carried to the event unchanged, e.g. `{ from: 'search' }` */
  extra?: Record<string, string>
): (slug: string, at?: number) => void {
  const routeKey = useRouteKey();

  useEffect(() => {
    setEventList(routeKey, events);
  }, [routeKey, events]);
  useEffect(() => () => forgetEventList(routeKey), [routeKey]);

  return useCallback(
    (slug: string, at?: number) => {
      const place = at ?? events.findIndex((event) => event.slug === slug);
      router.push({
        pathname: '/jesus/event/[slug]',
        params: { slug, ...extra, ...(place >= 0 ? { at: String(place) } : null) },
      });
    },
    [events, extra]
  );
}

type StackRoute = { key: string; name: string };
const NO_ROUTES: StackRoute[] = [];

/** One list for "no stack", so that reading it again never looks like a change */
function readRoutes(navigation: { getState?: () => { routes?: unknown } | undefined }) {
  return (navigation.getState?.()?.routes as StackRoute[] | undefined) ?? NO_ROUTES;
}

/**
 * For an event page: the route key of the list it was opened from, which is the nearest page
 * under it that is not itself an event. Events opened one from another ("Related events") are
 * passed over, as "back" passes over them too.
 */
export function useListOpenedFrom(): string | undefined {
  const navigation = useNavigation();
  const routeKey = useRouteKey();
  // Asked for during a page's first drawing, `navigation.getState()` can still hold the stack
  // from before the page opened, so it is read again once the page is up and when it changes
  const [routes, setRoutes] = useState<StackRoute[]>(() => readRoutes(navigation));
  useEffect(() => {
    const read = () => setRoutes(readRoutes(navigation));
    read();
    return navigation.addListener?.('state', read);
  }, [navigation]);

  let under = routes.findIndex((route) => route.key === routeKey) - 1;
  while (under >= 0 && JESUS_CONTENT_ROUTES.has(routes[under]?.name ?? '')) under -= 1;
  return under >= 0 ? routes[under]?.key : undefined;
}
