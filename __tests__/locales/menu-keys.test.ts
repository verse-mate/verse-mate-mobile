/**
 * Locales: `menu.*` keys
 *
 * The side menu reads its labels from this section and from the screens' own titles. A key missing in
 * one language falls back to English, which is the bug these keys fixed.
 */

import de from '@/locales/de.json';
import en from '@/locales/en.json';
import es from '@/locales/es.json';
import fr from '@/locales/fr.json';
import pt from '@/locales/pt.json';

type Menu = Record<string, string>;
const REUSED_KEYS = [
  'bookmarks.title',
  'notes.title',
  'highlights.title',
  'settings.title',
  'settings.help',
  'settings.logout',
  'auth.login.submit',
];
const lookup = (locale: unknown, key: string) =>
  key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], locale);
const menuOf = (locale: unknown) => (locale as { menu: Menu }).menu;

describe.each([
  ['de', de],
  ['es', es],
  ['fr', fr],
  ['pt', pt],
])('menu copy in %s', (_language, locale) => {
  it('has every key English has, each with text', () => {
    const menu = menuOf(locale);
    expect(Object.keys(menu).sort()).toEqual(Object.keys(menuOf(en)).sort());
    for (const value of Object.values(menu)) expect(value.trim()).not.toBe('');
  });

  it('has its own text for every screen title the menu reuses', () => {
    for (const key of REUSED_KEYS) {
      const value = lookup(locale, key);
      expect(typeof value).toBe('string');
      expect((value as string).trim()).not.toBe('');
    }
  });

  it('keeps the portal address in the coaching error', () => {
    expect(menuOf(locale).coaching_failed).toContain('{{url}}');
  });
});
