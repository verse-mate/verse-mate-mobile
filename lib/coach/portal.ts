export interface CoachPortal {
  url: string;
  origin: string;
}

const OUTSIDE_SCHEMES = new Set(['https:', 'mailto:', 'tel:']);
const SIGNED_IN_MARK = 'vm_app_session_set';

export function coachPortal(
  webUrl: string | undefined,
  { allowHttp = false }: { allowHttp?: boolean } = {}
): CoachPortal | null {
  const base = webUrl?.trim().replace(/\/+$/, '');
  if (!base) return null;
  try {
    const { origin, protocol } = new URL(base);
    if (protocol !== 'https:' && !(allowHttp && protocol === 'http:')) return null;
    return { url: `${base}/coach?in_app=1`, origin };
  } catch {
    return null;
  }
}

const PORTAL_PAGES = /^\/(coach|coach\/.*|login|create-account|auth\/callback\/.*)$/;

export function isPortalPage(url: string, origin: string): boolean {
  try {
    const page = new URL(url);
    return page.origin === origin && PORTAL_PAGES.test(page.pathname);
  } catch {
    return false;
  }
}

export function isSignOut(url: string, origin: string): boolean {
  try {
    const page = new URL(url);
    return page.origin === origin && page.pathname === '/logout';
  } catch {
    return false;
  }
}

export function opensOutside(url: string): boolean {
  try {
    return OUTSIDE_SCHEMES.has(new URL(url).protocol);
  } catch {
    return false;
  }
}

export function sessionCookieScript(token: string, origin: string): string {
  return `(function () {
  if (location.origin !== ${JSON.stringify(origin)}) return;
  var mark = ${JSON.stringify(SIGNED_IN_MARK)};
  try { if (sessionStorage.getItem(mark)) return; } catch (e) {}
  document.cookie = 'accessToken=' + encodeURIComponent(${JSON.stringify(token)}) + '; path=/; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : '');
  try { sessionStorage.setItem(mark, '1'); } catch (e) {}
})();
true;`;
}
