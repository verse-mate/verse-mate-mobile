import { initI18n } from '@/lib/i18n';
import {
  type PlanAction,
  PlanStoreError,
  planActionFailureMessage,
} from '@/lib/reading-plans/errors';
import de from '@/locales/de.json';
import en from '@/locales/en.json';
import es from '@/locales/es.json';
import fr from '@/locales/fr.json';
import pt from '@/locales/pt.json';

jest.mock('expo-localization', () => ({
  getLocales: jest.fn(() => [{ languageCode: 'en' }]),
}));

const flat = (node: object, path = ''): Record<string, string> =>
  Object.assign(
    {},
    ...Object.entries(node).map(([key, value]) =>
      typeof value === 'string' ? { [path + key]: value } : flat(value, `${path}${key}.`)
    )
  );

const valuesIn = (words: string) => (words.match(/\{\{\w+\}\}/g) ?? []).sort();

describe('locales — reading_plans.*', () => {
  describe.each(Object.entries({ es, de, fr, pt }))('in %s', (_code, words) => {
    it('has every word, with the same values to fill in', () => {
      const translated = flat(words.reading_plans);
      const valuesByKey = (all: Record<string, string>) =>
        Object.keys(flat(en.reading_plans)).map((key) => [key, all[key] && valuesIn(all[key])]);

      expect(valuesByKey(translated)).toEqual(valuesByKey(flat(en.reading_plans)));
    });

    it('names every shelf', () => {
      expect(Object.keys(words.reading_plans.shelves)).toEqual(
        expect.arrayContaining([
          'featured',
          'by-theme',
          'by-book',
          'short-plans',
          'bible-in-a-year',
        ])
      );
    });
  });

  it.each([
    ['es', es, ['Romanos', 'esperanza', '30 días']],
    ['pt', pt, ['Romanos', 'esperança', '30 dias']],
    ['de', de, ['Romans', 'hope', '30 days']],
    ['fr', fr, ['Romans', 'hope', '30 days']],
  ])('in %s suggests words that the plans have', (_code, words, examples) => {
    for (const example of examples) {
      expect(words.reading_plans.home.noMatchBody).toContain(example);
    }
  });

  it.each([
    ['es', es, 'inglés'],
    ['pt', pt, 'inglês'],
  ])('in %s does not send the reader to English', (_code, words, english) => {
    expect(words.reading_plans.home.noMatchBody).not.toContain(english);
  });

  it('has a string for every failure message the plan actions report', async () => {
    const i18n = await initI18n();
    const actions: PlanAction[] = ['start', 'tick', 'catchUp', 'stop'];
    const failures = [
      new PlanStoreError('unknown', 'boom'),
      new PlanStoreError('date_out_of_range', 'wrong date'),
    ];

    for (const action of actions) {
      for (const failure of failures) {
        const key = planActionFailureMessage(action, failure);
        expect(i18n.exists(key)).toBe(true);
      }
    }
  });
});
