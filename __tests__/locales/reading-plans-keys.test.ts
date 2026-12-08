import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { changeLanguage, initI18n } from '@/lib/i18n';
import {
  type PlanAction,
  PlanStoreError,
  planActionFailureMessage,
} from '@/lib/reading-plans/errors';
import es from '@/locales/es.json';

jest.mock('expo-localization', () => ({
  getLocales: jest.fn(() => [{ languageCode: 'en' }]),
}));

describe('locales — reading_plans.*', () => {
  afterEach(async () => {
    await changeLanguage('en');
  });

  it('has Spanish for every list chrome string the plans home screen uses', () => {
    const source = readFileSync(join(__dirname, '../../app/plans/index.tsx'), 'utf8');
    const keys = [
      ...new Set(
        [...source.matchAll(/t\(\s*'(reading_plans\.(?:common|home)\.[\w.]+)'/g)].map(
          ([, key]) => key
        )
      ),
    ];
    const lookup = (path: string) =>
      path
        .split('.')
        .reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], es);
    const missing = keys.filter(
      (key) => lookup(key) === undefined && lookup(`${key}_one`) === undefined
    );

    expect(keys.length).toBeGreaterThan(10);
    expect(missing).toEqual([]);
  });

  it.each(['fr', 'de', 'pt'])(
    'falls back to English in %s, since plans ship in English only',
    async (code) => {
      const i18n = await initI18n();
      await changeLanguage(code);

      expect(i18n.t('reading_plans.home.myPlans')).toBe('My Plans');
      expect(i18n.t('reading_plans.common.days', { count: 30 })).toBe('30 days');
      expect(i18n.t('reading_plans.home.noMatchTitle', { query: 'hope' })).toBe(
        'No plans match "hope"'
      );
    }
  );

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
