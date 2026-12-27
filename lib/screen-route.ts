/** Links that name a screen of the app. A topic or a chapter is read apart, by the root layout */

import { resolveJesusDeepLink } from '@/lib/jesus/deep-link';
import { invitationRoute } from '@/lib/plan-groups/invitation-link';

const NAME_OF_GOD = /(?:versemate:\/\/\/?|https?:\/\/[^/]+\/)names-of-god\/([^/?#]+)/;

export function screenRoute(url: string): string | null {
  const nameId = url.match(NAME_OF_GOD)?.[1];
  if (nameId) return `/names-of-god/${nameId}`;
  return resolveJesusDeepLink(url) ?? invitationRoute(url);
}
