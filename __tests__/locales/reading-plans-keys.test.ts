import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { changeLanguage, initI18n } from '@/lib/i18n';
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

const HOME_SOURCES = [
  'app/plans/index.tsx',
  'app/plans/shelf/[shelf].tsx',
  'components/reading-plans/find-plans.tsx',
  'components/reading-plans/my-plans.tsx',
  'components/reading-plans/plan-results.tsx',
  'components/reading-plans/ui.tsx',
];

const PLAN_SCREENS_ONLY = [
  'common.onTrack',
  'common.daysAhead',
  'common.close',
  'common.closeSheet',
];

const flat = (node: object, path = ''): Record<string, string> =>
  Object.assign(
    {},
    ...Object.entries(node).map(([key, value]) =>
      typeof value === 'string' ? { [path + key]: value } : flat(value, `${path}${key}.`)
    )
  );

const valuesIn = (words: string) => (words.match(/\{\{\w+\}\}/g) ?? []).sort();

describe('locales — reading_plans.*', () => {
  afterEach(async () => {
    await changeLanguage('en');
  });

  describe.each(Object.entries({ es, de, fr, pt }))('the plans home in %s', (code, words) => {
    const homeWords = HOME_SOURCES.flatMap((path) => {
      const source = readFileSync(join(__dirname, '../..', path), 'utf8');
      return [...source.matchAll(/'reading_plans\.((?:common|home|errors|plan)\.\w+)'/g)].map(
        ([, key]) => key
      );
    });

    it('has every word of the home, with the same values to fill in', () => {
      const english = flat(en.reading_plans);
      const translated = flat(words.reading_plans);
      const wanted = Object.keys(english).filter((key) => {
        const word = key.replace(/_(one|other)$/, '');
        return homeWords.includes(word) && !PLAN_SCREENS_ONLY.includes(word);
      });

      expect(wanted.length).toBeGreaterThan(40);
      expect(wanted.filter((key) => !translated[key])).toEqual([]);
      for (const key of wanted) {
        expect([key, valuesIn(translated[key])]).toEqual([key, valuesIn(english[key])]);
      }
    });

    it('names the three shelves the home shows as rows', () => {
      expect(Object.keys(words.reading_plans.shelves)).toEqual(
        expect.arrayContaining(['by-book', 'short-plans', 'bible-in-a-year'])
      );
    });

    it('is what the app shows', async () => {
      const i18n = await initI18n();
      await changeLanguage(code);

      expect(i18n.t('reading_plans.home.topics')).toBe(words.reading_plans.home.topics);
    });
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
