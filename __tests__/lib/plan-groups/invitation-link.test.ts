import { safeReturnTo } from '@/lib/auth/return-to';
import { invitationUrl } from '@/lib/plan-groups/invitation';
import {
  interruptByIntroduction,
  invitationRoute,
  takeInterrupted,
} from '@/lib/plan-groups/invitation-link';

const CODE = 'k7m2q9x4w8n3p5r6';

describe('a link to an invitation', () => {
  it.each([
    ['the one the host sends', invitationUrl(CODE)],
    ['the app’s scheme', `versemate:///join/${CODE}`],
    ['the app’s scheme, typed', `versemate://join/${CODE}`],
    ['one with what a messaging app adds', `${invitationUrl(CODE)}/?utm_source=chat`],
    ['one that took the full stop after it', `${invitationUrl(CODE)}.`],
    ['one that took the word after it', `${invitationUrl(CODE)}Look`],
  ])('opens the invitation from %s', (_what, url) => {
    expect(invitationRoute(url)).toBe(`/join/${CODE}`);
  });

  it('takes a link that was cut short to the invitation screen, which says it does not work', () => {
    expect(invitationRoute(invitationUrl('k7m2q9'))).toBe('/join/k7m2q9');
  });

  it.each([
    'https://example.org/join/abc',
    'https://app.versemate.org/bible/43/3?next=/join/abc',
    'https://app.versemate.org/joined/abc',
    'https://app.versemate.org/join',
  ])('is not %s', (url) => {
    expect(invitationRoute(url)).toBeNull();
  });
});

describe('where a sign-in may return to', () => {
  it.each([`/join/${CODE}`, '/plans/hope'])('is %s', (path) => {
    expect(safeReturnTo(path)).toBe(path);
  });

  it.each(['/join/', `/join/${CODE}/../../x`, '//evil.org', `/join/${CODE}?x=1`, undefined])(
    'is not %s',
    (path) => {
      expect(safeReturnTo(path)).toBeUndefined();
    }
  );
});

describe('an invitation interrupted by the introduction', () => {
  it('is what comes after it, once', () => {
    interruptByIntroduction(`/join/${CODE}`);
    interruptByIntroduction('/bible/1/1');
    expect(takeInterrupted()).toBe(`/join/${CODE}`);
    expect(takeInterrupted()).toBeNull();
  });

  it('is nothing for any other page', () => {
    interruptByIntroduction('/bible/43/3');
    expect(takeInterrupted()).toBeNull();
  });
});
