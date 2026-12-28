/**
 * Jesus deep links → an in-app route.
 *
 * Kept out of `app/_layout.tsx` and behind a plain function because this is the
 * part of the feature with no UI to notice when it breaks: a wrong pattern here
 * means a shared link opens the reader instead, silently, and only a user
 * following a link from outside the app ever sees it.
 *
 * Every link shape the app receives is handled (`utils/own-links`): the web app's Jesus URLs are
 * path-identical to ours.
 */

import { ownPath } from '@/utils/own-links';

/**
 * The sections with a `[slug]` route under app/jesus/. `collection` is not one:
 * neither app has a collection screen, so such a link opens the hub.
 */
const SLUG_SECTIONS = ['event', 'browse', 'theme', 'study', 'entry'] as const;

/**
 * Matched against the PATH only, anchored at its start, so a Jesus URL sitting
 * inside another link's query string is not mistaken for this one. The
 * trailing lookahead is what stops `/jesus-quotes` being read as `/jesus`.
 */
const JESUS_PATH = new RegExp(
  `^/jesus(?:/(life)|/(${SLUG_SECTIONS.join('|')})/([^/?#]+))?(?=$|[/?#])`
);

/** The route this url should open, or null when it is not a Jesus link at all. */
export function resolveJesusDeepLink(url: string): string | null {
  const path = ownPath(url);
  if (!path) return null;
  const match = path.match(JESUS_PATH);
  if (!match) return null;

  const [, life, section, slug] = match;
  if (life) return '/jesus/life';
  if (section && slug) return `/jesus/${section}/${slug}`;
  return '/jesus';
}
