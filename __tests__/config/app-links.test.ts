import appConfig from '@/app.config';

type Rule = Partial<Record<'scheme' | 'host' | 'path' | 'pathPrefix', string>>;

const filters: { action: string; autoVerify: boolean; data: Rule[]; category: string[] }[] =
  appConfig.expo.android.intentFilters;

const MODELLED = ['scheme', 'host', 'path', 'pathPrefix'];

const opensTheApp = (address: string) => {
  const { protocol, host, pathname } = new URL(address, 'https://app.versemate.org');
  return filters.some(({ action, autoVerify, category, data }) => {
    const unknown = data.flatMap(Object.keys).filter((key) => !MODELLED.includes(key));
    if (unknown.length || data.some((rule) => rule.host?.includes('*')))
      throw new Error(`This test does not know how Android reads ${JSON.stringify(data)}`);
    const pathRules = data.filter((rule) => rule.path ?? rule.pathPrefix);
    return (
      action === 'VIEW' &&
      autoVerify &&
      ['BROWSABLE', 'DEFAULT'].every((name) => category.includes(name)) &&
      data.some((rule) => `${rule.scheme}:` === protocol) &&
      data.some((rule) => rule.host === host) &&
      (pathRules.length === 0 ||
        pathRules.some(
          (rule) =>
            rule.path === pathname || (rule.pathPrefix && pathname.startsWith(rule.pathPrefix))
        ))
    );
  });
};

describe('web addresses that open the Android app', () => {
  it.each([
    '/plans',
    '/plans?tab=find',
    '/plans/hope',
    '/plans/run/r1/settings?from=link',
    '/join/k7m2q9x4w8n3p5r6',
    '/bible/john/3?plan=r1&day=2&seg=1',
    '/topic/events/the-resurrection',
    '/names-of-god/elohim',
  ])('%s does', (path) => {
    expect(opensTheApp(path)).toBe(true);
  });

  it.each(['/', '/plansale', '/coach', '/jesus', 'https://mobile.versemate.org/plans/hope'])(
    '%s stays in the browser',
    (address) => {
      expect(opensTheApp(address)).toBe(false);
    }
  );
});
