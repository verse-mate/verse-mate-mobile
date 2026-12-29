import { planLinkRoute } from '@/utils/plan-link';

const OF_THE_APP = 'https://app.versemate.org';

beforeEach(() => {
  process.env.EXPO_PUBLIC_WEB_URL = OF_THE_APP;
});

it.each([
  ['versemate:///plans', '/plans'],
  ['versemate://plans?tab=find', '/plans?tab=find'],
  ['versemate://plans/hope', '/plans/hope'],
  ['versemate:///plans/run/r1?day=2', '/plans/run/r1?day=2'],
  ['versemate:///plans/run/r1/settings', '/plans/run/r1/settings'],
  [`${OF_THE_APP}/plans/devotional?plan=r1&day=1&seg=0`, '/plans/devotional?plan=r1&day=1&seg=0'],
  [
    'versemate:///bible/40/1?day=1&seg=1&plan=r1&verse=3',
    '/bible/40/1?day=1&seg=1&plan=r1&verse=3',
  ],
  [`${OF_THE_APP}/bible/john/3?plan=r1`, '/bible/john/3?plan=r1'],
])('opens %s with all its parameters', (url, route) => {
  expect(planLinkRoute(url)).toBe(route);
});

it.each([
  'versemate:///bible/43/3',
  'versemate:///bible/43/3?plan=',
  'versemate:///bible/99/1?plan=r1',
  'versemate:///bible/43/3?tab=summary#plan=r1',
  'versemate:///bible/43/3?verseStart=16&src=widget',
  'versemate:///planets',
  `${OF_THE_APP}/jesus/life?next=/plans`,
  'https://example.com/plans',
  'versemate:///plans/../settings',
  'versemate:///plans/%2e%2E/settings',
  'versemate:///plans/..\\settings',
  'versemate://bible/../43/3?plan=r1',
])('leaves %s alone', (url) => {
  expect(planLinkRoute(url)).toBeNull();
});
