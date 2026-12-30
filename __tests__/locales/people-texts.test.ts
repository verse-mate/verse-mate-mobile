import de from '@/locales/de.json';
import en from '@/locales/en.json';
import es from '@/locales/es.json';
import fr from '@/locales/fr.json';
import pt from '@/locales/pt.json';

type Tree = { [key: string]: string | Tree };

const flat = (tree: Tree, at = ''): Record<string, string> =>
  Object.assign(
    {},
    ...Object.entries(tree).map(([key, value]) =>
      typeof value === 'string' ? { [at + key]: value } : flat(value, `${at}${key}.`)
    )
  );

const slots = (words: string) => (words.match(/{{\w+}}|<\/?\w+>/g) ?? []).sort();

type Section = 'comments' | 'invitation';

describe.each<Section>(['comments', 'invitation'])('the texts of %s', (section) => {
  const english = flat(en[section]);

  it.each([
    ['pt', pt],
    ['es', es],
    ['fr', fr],
    ['de', de],
  ])('are all in %s, with the same names and numbers in them', (_, catalog) => {
    const translated = flat(catalog[section]);
    const untranslated = Object.keys(english).filter(
      (key) => !translated[key] || translated[key] === english[key]
    );
    const different = Object.keys(english).filter(
      (key) => `${slots(translated[key] ?? '')}` !== `${slots(english[key])}`
    );

    expect(untranslated).toEqual([]);
    expect(different).toEqual([]);
  });
});
