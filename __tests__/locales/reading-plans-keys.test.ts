import { changeLanguage, initI18n } from '@/lib/i18n';
import {
  type PlanAction,
  PlanStoreError,
  planActionFailureMessage,
} from '@/lib/reading-plans/errors';

jest.mock('expo-localization', () => ({
  getLocales: jest.fn(() => [{ languageCode: 'en' }]),
}));

describe('locales — reading_plans.*', () => {
  afterEach(async () => {
    await changeLanguage('en');
  });

  it('shows the plans list chrome in Spanish, with the shelves named by slug', async () => {
    const i18n = await initI18n();
    await changeLanguage('es');

    expect(i18n.t('reading_plans.home.myPlans')).toBe('Mis planes');
    expect(i18n.t('reading_plans.common.days', { count: 30 })).toBe('30 días');
    expect(i18n.t('reading_plans.shelves.by-theme', { defaultValue: 'By theme' })).toBe('Por tema');
    expect(i18n.t('reading_plans.plan.startPlan')).toBe('Start Plan');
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
