const PLAN_PAGE = /^\/plans\/([a-z0-9-]+)$/;

export function safeReturnTo(value: string | undefined): string | undefined {
  return value && PLAN_PAGE.test(value) ? value : undefined;
}

export function planSlugOf(returnTo: string | undefined): string | undefined {
  return returnTo ? PLAN_PAGE.exec(returnTo)?.[1] : undefined;
}
