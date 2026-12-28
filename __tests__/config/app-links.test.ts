import appConfig from '@/app.config';

type Rule = { scheme: string; host: string; path?: string; pathPrefix?: string };

const filters: { action: string; autoVerify: boolean; data: Rule[]; category: string[] }[] =
  appConfig.expo.android.intentFilters;

const opensTheApp = (address: string) => {
  const { protocol, host, pathname } = new URL(address, 'https://app.versemate.org');
  return filters.some(
    ({ action, autoVerify, category, data }) =>
      action === 'VIEW' &&
      autoVerify &&
      category.includes('BROWSABLE') &&
      data.some(
        (rule) =>
          `${rule.scheme}:` === protocol &&
          rule.host === host &&
          (rule.path === pathname ||
            (rule.pathPrefix !== undefined && pathname.startsWith(rule.pathPrefix)))
      )
  );
};

describe('web addresses that open the Android app', () => {
  it.each([
    '/plans',
    '/plans?tab=find',
    '/plans/hope',
    '/plans/streak',
    '/plans/devotional?run=r1&day=2&seg=1',
    '/plans/run/r1?day=2',
    '/plans/run/r1/settings',
    '/join/k7m2q9x4w8n3p5r6',
    '/bible/john/3?plan=r1&day=2&seg=1',
  ])('%s does', (path) => {
    expect(opensTheApp(path)).toBe(true);
  });

  it.each([
    '/',
    '/plansale',
    '/plans-for-churches',
    '/coach',
    '/login',
    'https://mobile.versemate.org/plans/hope',
    'https://versemate.org/plans',
  ])('%s stays in the browser', (address) => {
    expect(opensTheApp(address)).toBe(false);
  });
});
