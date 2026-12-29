/** Links that already are a route of the app: the reading plans, and the screens beside the Bible */

import { ownPath } from '@/utils/own-links';
import { parseChapterShareUrl } from '@/utils/sharing/generate-chapter-share-url';

const PLANS = /^\/plans(?=$|[/?#])/;
const PASSAGE = /^\/bible\/[^?#]*\?(?:[^#]*&)?plan=[^&#]/;
/** `..`, also encoded: the router resolves it to a screen that is not a plan's */
const CLIMBS = /[/\\](?:\.|%2e){2}(?=$|[/\\?#])/i;

const TEXTS = /^\/(?:bible|topic)(?=$|[/?#])/;

/** The route this url should open, with all its parameters, or null when no plan is in it */
export function planLinkRoute(url: string): string | null {
  const path = ownPath(url);
  if (!path || CLIMBS.test(path)) return null;
  if (PLANS.test(path)) return path;
  return PASSAGE.test(path) && parseChapterShareUrl(url) ? path : null;
}

/** The route of a link to any other screen; a chapter or a topic is parsed into its route instead */
export function screenLinkRoute(url: string): string | null {
  const path = ownPath(url);
  return path && !path.startsWith('//') && !CLIMBS.test(path) && !TEXTS.test(path) ? path : null;
}
