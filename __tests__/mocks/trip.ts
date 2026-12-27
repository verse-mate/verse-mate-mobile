/** A small router for tests that walk through several screens: the places visited, last one shown */

import { useEffect, useSyncExternalStore } from 'react';

type Params = Record<string, string | undefined>;
export type Place = { path: string; params: Params };
export type Href = string | { pathname: string; params?: Params };

const listeners = new Set<() => void>();

const listen = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const mockTrip = {
  places: [] as Place[],
  here: () => mockTrip.places[mockTrip.places.length - 1],
  go(places: Place[]) {
    mockTrip.places = places;
    for (const listener of listeners) listener();
  },
};

export const useMockPlace = () => useSyncExternalStore(listen, mockTrip.here);

export const mockPlaceOf = (href: Href): Place => {
  if (typeof href !== 'string') return { path: href.pathname, params: href.params ?? {} };
  const run = href.match(/^\/plans\/run\/([^/]+)$/)?.[1];
  return run
    ? { path: '/plans/run/[subscriptionId]', params: { subscriptionId: run } }
    : { path: href, params: {} };
};

/** What `expo-router` answers in these tests */
export const mockExpoRouter = {
  useFocusEffect: (effect: () => undefined | (() => void)) => useEffect(effect, [effect]),
  useIsFocused: () => true,
  useLocalSearchParams: () => useMockPlace().params,
  router: {
    push: (href: Href) => mockTrip.go([...mockTrip.places, mockPlaceOf(href)]),
    replace: (href: Href) => mockTrip.go([...mockTrip.places.slice(0, -1), mockPlaceOf(href)]),
    dismissTo: (href: Href) => mockTrip.go([mockPlaceOf(href)]),
    back: () => mockTrip.go(mockTrip.places.slice(0, -1)),
    canGoBack: () => mockTrip.places.length > 1,
    setParams: (params: Params) =>
      mockTrip.go([
        ...mockTrip.places.slice(0, -1),
        { ...mockTrip.here(), params: { ...mockTrip.here().params, ...params } },
      ]),
  },
};
