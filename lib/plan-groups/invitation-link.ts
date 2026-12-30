/** Links to an invitation, and the one that the introduction screens interrupted */

import { ownPath } from '@/utils/own-links';

/** A code has 16 characters: whatever a message puts after it is left out */
const INVITATION = /^\/join\/([a-z0-9]{16}|[A-Za-z0-9]+)/;

export const invitationPath = (code: string) => `/join/${code}`;

/** The code in a path of the app, or null when it is not an invitation */
export const invitationCodeIn = (path: string | undefined) => path?.match(INVITATION)?.[1] ?? null;

/** The route this url should open, or null when it is not an invitation */
export function invitationRoute(url: string): string | null {
  const code = invitationCodeIn(ownPath(url) ?? undefined);
  return code && invitationPath(code);
}

let interrupted: string | null = null;

/** A person who opens the app for the first time from an invitation goes on to it afterwards */
export function interruptByIntroduction(path: string): void {
  const code = invitationCodeIn(path);
  if (code) interrupted = invitationPath(code);
}

export function takeInterrupted(): string | null {
  const path = interrupted;
  interrupted = null;
  return path;
}
