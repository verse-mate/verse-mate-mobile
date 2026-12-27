import i18next from 'i18next';
import { initI18n } from '@/lib/i18n';
import { invitationMessage } from '@/lib/plan-groups/invitation';

const TODAY = '2027-01-07';
const plan = { title: 'Hope', durationDays: 7, code: 'K7Q2WXYZ' };

const inLanguage = (language: string, startDate: string) =>
  invitationMessage({ ...plan, startDate }, TODAY, language, i18next.getFixedT(language));

beforeAll(async () => {
  await initI18n();
});

describe('the invitation a host sends', () => {
  it.each([
    ['en', 'Would you read Hope with me? 7 days, starting January 8.'],
    ['pt', 'Quer ler Hope comigo? São 7 dias, a partir de 8 de janeiro.'],
    ['es', '¿Quieres leer Hope conmigo? Son 7 días, a partir del 8 de enero.'],
    ['fr', 'Tu veux lire Hope avec moi ? 7 jours, à partir du 8 janvier.'],
    ['de', 'Möchtest du Hope mit mir lesen? 7 Tage, ab dem 8. Januar.'],
  ])(
    'is written in %s, with the plan, its length, its first day and the link',
    (language, words) => {
      expect(inLanguage(language, '2027-01-08')).toBe(
        `${words}\nhttps://app.versemate.org/join/K7Q2WXYZ`
      );
    }
  );

  it('says of a plan already running when it started', () => {
    expect(inLanguage('en', '2027-01-06')).toMatch(/started January 6/);
    expect(inLanguage('en', TODAY)).toMatch(/starting January 7/);
  });
});
