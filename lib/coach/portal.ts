export interface CoachPortal {
  url: string;
  origin: string;
}

const OUTSIDE_SCHEMES = new Set(['https:', 'mailto:', 'tel:']);
const SIGNED_IN_MARK = 'vm_app_session_set';

/**
 * The portal's address. `theme` is the app's own light or dark: the portal shows the same, rather
 * than the web view's own saved setting.
 */
export function coachPortal(
  webUrl: string | undefined,
  { allowHttp = false, theme }: { allowHttp?: boolean; theme?: 'light' | 'dark' } = {}
): CoachPortal | null {
  const base = webUrl?.trim().replace(/\/+$/, '');
  if (!base) return null;
  try {
    const { origin, protocol } = new URL(base);
    if (protocol !== 'https:' && !(allowHttp && protocol === 'http:')) return null;
    return { url: `${base}/coach?in_app=1${theme ? `&theme=${theme}` : ''}`, origin };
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

/**
 * Switches an open portal to the app's theme without reloading it (the app's theme can change while
 * Coaching is open: auto, sunrise and sunset). The portal keeps the theme for the rest of the visit.
 */
export function portalThemeScript(theme: 'light' | 'dark'): string {
  return `try{sessionStorage.setItem('coach_in_app_theme',${JSON.stringify(theme)});document.documentElement.classList.toggle('dark',${theme === 'dark'});}catch(e){}true;`;
}
