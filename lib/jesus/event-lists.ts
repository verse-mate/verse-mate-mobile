/**
 * The events each open Jesus list shows, in the order it shows them.
 *
 * An event opened from a list steps to the previous and the next one of that list, as a chapter
 * steps to its neighbours. The event page is a different page from the list, so the list leaves
 * its events here, filed under its own route key: two copies of one list in the stack never mix.
 *
 * Nothing is saved: a list's entry goes when the list does.
 */

/** Pages that hold content rather than list it */
export const JESUS_CONTENT_ROUTES = new Set(['event/[slug]', 'entry/[slug]']);

export interface ListedEvent {
  slug: string;
}

const lists = new Map<string, ListedEvent[]>();

export function setEventList(routeKey: string, events: ListedEvent[]) {
  lists.set(routeKey, events);
}

export function eventList(routeKey: string | undefined): ListedEvent[] {
  return (routeKey && lists.get(routeKey)) || [];
}

export function forgetEventList(routeKey: string) {
  lists.delete(routeKey);
}

/**
 * Where an event sits in its list: by the position it was opened at when that still holds (one
 * event can be listed under two topics), otherwise by its first place in the list.
 */
export function positionInList(events: ListedEvent[], slug: string, at?: number): number {
  if (at !== undefined && events[at]?.slug === slug) return at;
  return events.findIndex((event) => event.slug === slug);
}
