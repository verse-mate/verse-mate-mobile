const PLAN_PAGE = /^\/plans\/([a-z0-9-]+)$/;
const INVITATION = /^\/join\/([A-Za-z0-9]+)$/;

export function safeReturnTo(value: string | undefined): string | undefined {
  return value && (PLAN_PAGE.test(value) || INVITATION.test(value)) ? value : undefined;
}

export function planSlugOf(returnTo: string | undefined): string | undefined {
  return returnTo ? PLAN_PAGE.exec(returnTo)?.[1] : undefined;
}

export function invitationCodeOf(returnTo: string | undefined): string | undefined {
  return returnTo ? INVITATION.exec(returnTo)?.[1] : undefined;
}
