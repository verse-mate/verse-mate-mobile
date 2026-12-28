/** Links into the reading plans: their own screens, and a chapter opened as a plan's passage */

import { ownPath } from '@/utils/own-links';
import { parseChapterShareUrl } from '@/utils/sharing/generate-chapter-share-url';

const PLANS = /^\/plans(?=$|[/?#])/;
const PASSAGE = /^\/bible\/[^?#]*\?(?:[^#]*&)?plan=[^&#]/;

/** The route this url should open, with all its parameters, or null when no plan is in it */
export function planLinkRoute(url: string): string | null {
  const path = ownPath(url);
  if (!path) return null;
  if (PLANS.test(path)) return path;
  return PASSAGE.test(path) && parseChapterShareUrl(url) ? path : null;
}
