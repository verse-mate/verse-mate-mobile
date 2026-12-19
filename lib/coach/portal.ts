export interface CoachPortal {
  url: string;
  origin: string;
}

export function coachPortal(webUrl: string | undefined): CoachPortal | null {
  const base = webUrl?.trim().replace(/\/+$/, '');
  if (!base) return null;
  try {
    const { origin } = new URL(base);
    if (origin === 'null') return null;
    return { url: `${base}/coach?in_app=1`, origin };
  } catch {
    return null;
  }
}

export function isPortalUrl(url: string, origin: string): boolean {
  try {
    return new URL(url).origin === origin;
  } catch {
    return false;
  }
}

export function sessionCookieScript(token: string, origin: string): string {
  return `(function () {
  if (location.origin !== ${JSON.stringify(origin)}) return;
  document.cookie = 'accessToken=' + encodeURIComponent(${JSON.stringify(token)}) + '; path=/; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : '');
})();
true;`;
}
