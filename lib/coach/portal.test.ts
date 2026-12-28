import {
  coachPortal,
  isPortalPage,
  opensOutside,
  portalThemeScript,
  sessionCookieScript,
} from './portal';

function runScript(script: string, href: string, stored = new Map<string, string>()) {
  const location = new URL(href);
  const jar: string[] = [];
  const document = {
    set cookie(value: string) {
      jar.push(value);
    },
  };
  const sessionStorage = {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
  };
  new Function('location', 'document', 'sessionStorage', script)(location, document, sessionStorage);
  return jar;
}

describe('coachPortal', () => {
  it('opens the coach page flagged as in-app, without a doubled slash', () => {
    expect(coachPortal('https://app.versemate.org/')).toEqual({
      url: 'https://app.versemate.org/coach?in_app=1',
      origin: 'https://app.versemate.org',
    });
  });

  it('says which theme the app shows, so the portal matches it', () => {
    expect(coachPortal('https://app.versemate.org', { theme: 'dark' })?.url).toBe(
      'https://app.versemate.org/coach?in_app=1&theme=dark'
    );
  });

  it('refuses a plain-http portal outside development, where the session would travel in the clear', () => {
    expect(coachPortal('http://app.versemate.org')).toBeNull();
    expect(coachPortal('http://localhost:5287', { allowHttp: true })?.origin).toBe('http://localhost:5287');
  });

  it('has no portal without a usable web address', () => {
    expect(coachPortal(undefined)).toBeNull();
    expect(coachPortal('  ')).toBeNull();
    expect(coachPortal('not a url')).toBeNull();
  });
});

describe('isPortalPage', () => {
  const origin = 'https://app.versemate.org';

  it('keeps the coaching pages and their sign-in in the app', () => {
    for (const path of ['/coach', '/coach/sessions?x=1', '/login', '/create-account', '/auth/callback/google']) {
      expect(isPortalPage(`${origin}${path}`, origin)).toBe(true);
    }
  });

  it("keeps the rest of the site out, whose reader carries its own sign-out", () => {
    expect(isPortalPage(`${origin}/bible/john/3`, origin)).toBe(false);
    expect(isPortalPage(`${origin}/menu/settings`, origin)).toBe(false);
    expect(isPortalPage(`${origin}/`, origin)).toBe(false);
    expect(isPortalPage(`${origin}/logout`, origin)).toBe(false);
    expect(isPortalPage(`${origin}/coaching-elsewhere`, origin)).toBe(false);
  });

  it('keeps every other site out', () => {
    expect(isPortalPage('https://zoom.us/coach', origin)).toBe(false);
    expect(isPortalPage('https://app.versemate.org.evil.test/coach', origin)).toBe(false);
    expect(isPortalPage('http://app.versemate.org/coach', origin)).toBe(false);
    expect(isPortalPage('garbage', origin)).toBe(false);
  });
});

describe('opensOutside', () => {
  it('hands web, mail and phone links to the system', () => {
    expect(opensOutside('https://zoom.us/j/123')).toBe(true);
    expect(opensOutside('mailto:coach@versemate.org')).toBe(true);
    expect(opensOutside('tel:+15550100')).toBe(true);
  });

  it("drops the app's own links and other schemes a page could abuse", () => {
    expect(opensOutside('versemate://e2e-auth?accessToken=x')).toBe(false);
    expect(opensOutside('intent://scan/#Intent;scheme=zxing;end')).toBe(false);
    expect(opensOutside('javascript:alert(1)')).toBe(false);
    expect(opensOutside('file:///etc/hosts')).toBe(false);
    expect(opensOutside('http://zoom.us/j/123')).toBe(false);
    expect(opensOutside('garbage')).toBe(false);
  });
});

describe('sessionCookieScript', () => {
  const origin = 'https://app.versemate.org';

  it("signs the portal in with the app's session", () => {
    expect(runScript(sessionCookieScript('tok/en+1', origin), 'https://app.versemate.org/coach')).toEqual([
      'accessToken=tok%2Fen%2B1; path=/; SameSite=Lax; Secure',
    ]);
  });

  it('writes nothing on any other site', () => {
    expect(runScript(sessionCookieScript('token', origin), 'https://zoom.us/j/1')).toEqual([]);
  });

  it('keeps a hostile token a string, never code', () => {
    const token = '");globalThis.pwned=1;("';
    const jar = runScript(sessionCookieScript(token, origin), 'https://app.versemate.org/coach');
    expect(jar).toEqual([`accessToken=${encodeURIComponent(token)}; path=/; SameSite=Lax; Secure`]);
    expect((globalThis as { pwned?: number }).pwned).toBeUndefined();
  });

  it('signs in once per screen, so a later reload keeps a sign-out or another account', () => {
    const stored = new Map<string, string>();
    const script = sessionCookieScript('token', origin);
    expect(runScript(script, 'https://app.versemate.org/coach', stored)).toHaveLength(1);
    expect(runScript(script, 'https://app.versemate.org/coach/settings', stored)).toEqual([]);
  });
});

describe('portalThemeScript', () => {
  it('switches the open portal and keeps the theme for the visit', () => {
    const stored = new Map<string, string>();
    const classes = new Set<string>();
    const document = {
      documentElement: {
        classList: {
          toggle: (name: string, on: boolean) => (on ? classes.add(name) : classes.delete(name)),
        },
      },
    };
    const sessionStorage = { setItem: (key: string, value: string) => stored.set(key, value) };
    new Function('document', 'sessionStorage', portalThemeScript('dark'))(document, sessionStorage);
    expect(classes.has('dark')).toBe(true);
    expect(stored.get('coach_in_app_theme')).toBe('dark');
    new Function('document', 'sessionStorage', portalThemeScript('light'))(document, sessionStorage);
    expect(classes.has('dark')).toBe(false);
    expect(stored.get('coach_in_app_theme')).toBe('light');
  });
});
