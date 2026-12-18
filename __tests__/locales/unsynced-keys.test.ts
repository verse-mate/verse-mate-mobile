import de from '@/locales/de.json';
import en from '@/locales/en.json';
import es from '@/locales/es.json';
import fr from '@/locales/fr.json';
import pt from '@/locales/pt.json';

type Catalog = { settings: { unsynced: Record<string, string> } };

const placeholders = (text: string) => (text.match(/\{\{\w+\}\}/g) ?? []).sort();

describe('unsynced changes copy', () => {
  const english = (en as unknown as Catalog).settings.unsynced;

  it.each([
    ['de', de],
    ['es', es],
    ['fr', fr],
    ['pt', pt],
  ])('%s has every key with the same placeholders as English', (_lang, catalog) => {
    const translated = (catalog as unknown as Catalog).settings.unsynced;
    expect(Object.keys(translated).sort()).toEqual(Object.keys(english).sort());
    for (const [key, text] of Object.entries(english)) {
      expect(placeholders(translated[key])).toEqual(placeholders(text));
    }
  });
});
