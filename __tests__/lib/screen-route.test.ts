import { screenRoute } from '@/lib/screen-route';

const OF_THE_APP = 'https://app.versemate.org';

beforeEach(() => {
  process.env.EXPO_PUBLIC_WEB_URL = OF_THE_APP;
});

it.each([
  [`${OF_THE_APP}/join/k7m2q9x4w8n3p5r6`, '/join/k7m2q9x4w8n3p5r6'],
  ['versemate://join/k7m2q9x4w8n3p5r6?via=page', '/join/k7m2q9x4w8n3p5r6'],
  [`${OF_THE_APP}/jesus/life`, '/jesus/life'],
  ['versemate://names-of-god/elohim', '/names-of-god/elohim'],
])('opens %s on its own screen', (url, route) => {
  expect(screenRoute(url)).toBe(route);
});

it.each([`${OF_THE_APP}/bible/43/3`, `${OF_THE_APP}/topic/events/creation`])(
  'leaves %s to the readers of topics and chapters',
  (url) => {
    expect(screenRoute(url)).toBeNull();
  }
);
