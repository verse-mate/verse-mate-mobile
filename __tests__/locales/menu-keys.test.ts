/**
 * Locales: `menu.*` keys
 *
 * The side menu reads every label from this section, so a key missing in one language shows the
 * reader the raw key.
 */

import de from '@/locales/de.json';
import en from '@/locales/en.json';
import es from '@/locales/es.json';
import fr from '@/locales/fr.json';
import pt from '@/locales/pt.json';

type Menu = Record<string, string>;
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

  it('keeps the portal address in the coaching error', () => {
    expect(menuOf(locale).coaching_failed).toContain('{{url}}');
  });
});
