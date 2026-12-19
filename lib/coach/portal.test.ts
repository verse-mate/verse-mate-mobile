import { coachPortal, isPortalUrl, sessionCookieScript } from './portal';

function runScript(script: string, href: string) {
  const location = new URL(href);
  const jar: string[] = [];
  const document = {
    set cookie(value: string) {
      jar.push(value);
    },
  };
  new Function('location', 'document', script)(location, document);
  return jar;
}

describe('coachPortal', () => {
  it('opens the coach page flagged as in-app, without a doubled slash', () => {
    expect(coachPortal('https://app.versemate.org/')).toEqual({
      url: 'https://app.versemate.org/coach?in_app=1',
      origin: 'https://app.versemate.org',
    });
  });

  it('has no portal without a usable web address', () => {
    expect(coachPortal(undefined)).toBeNull();
    expect(coachPortal('  ')).toBeNull();
    expect(coachPortal('not a url')).toBeNull();
  });
});

describe('isPortalUrl', () => {
  const origin = 'https://app.versemate.org';

  it('keeps the portal itself in the app', () => {
    expect(isPortalUrl('https://app.versemate.org/coach/sessions?x=1', origin)).toBe(true);
  });

  it('sends every other address out of the app', () => {
    expect(isPortalUrl('https://zoom.us/j/123', origin)).toBe(false);
    expect(isPortalUrl('https://app.versemate.org.evil.test/coach', origin)).toBe(false);
    expect(isPortalUrl('http://app.versemate.org/coach', origin)).toBe(false);
    expect(isPortalUrl('mailto:coach@versemate.org', origin)).toBe(false);
    expect(isPortalUrl('garbage', origin)).toBe(false);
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
});
