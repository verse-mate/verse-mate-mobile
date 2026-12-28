/** Links to the reading plans, through the real root layout and the router's own link handling */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, render } from '@testing-library/react-native';
import * as Linking from 'expo-linking';
import { ExpoRoot, router, useIsFocused, useLocalSearchParams, usePathname } from 'expo-router';
import { inMemoryContext } from 'expo-router/build/testing-library/context-stubs';
import { useEffect } from 'react';
import { Text } from 'react-native';
import * as RootLayout from '@/app/_layout';
import * as PlansLayout from '@/app/plans/_layout';
import { returnToPlanDay } from '@/components/reading-plans/open-segment';

jest.mock('@react-native-community/netinfo', () =>
  jest.requireActual('@react-native-community/netinfo/jest/netinfo-mock')
);
jest.mock('@/lib/audio/expoAudioEngine', () => ({
  ExpoAudioEngine: jest.requireActual('@/lib/audio/stubAudioEngine').StubAudioEngine,
}));
jest.mock('@/lib/perf', () => ({
  ...jest.requireActual('@/lib/perf'),
  installPerfSession: () => () => {},
}));
jest.mock('@/hooks/use-push-notifications', () => ({ usePushNotifications: () => {} }));
jest.mock('@/hooks/use-plan-reminders', () => ({ usePlanReminders: () => {} }));
jest.mock('@/hooks/topics/use-cached-topics', () => ({ preloadAllTopicsCache: async () => {} }));
jest.mock('@/src/services/versionPolicy', () => ({
  checkVersionPolicy: async () => ({ mustUpgrade: false }),
}));
jest.mock('@/components/bible/MobileAudioPlayerRoot', () => ({
  MobileAudioPlayerRoot: () => null,
}));
jest.mock('@/components/launch/LaunchAnimation', () => ({ LaunchAnimation: () => null }));

let here = { path: '', params: {} as Record<string, unknown> };
let opened: string[] = [];

const at = (name: string) =>
  function Screen() {
    const path = usePathname();
    const params = useLocalSearchParams();
    useEffect(() => {
      opened.push(name);
    }, []);
    if (useIsFocused()) here = { path, params };
    return <Text>{name}</Text>;
  };

const SCREENS = {
  _layout: RootLayout as never,
  index: at('start'),
  'bible/[bookId]/[chapterNumber]': at('chapter'),
  'plans/_layout': PlansLayout as never,
  'plans/index': at('home'),
  'plans/[slug]': at('plan'),
  'plans/devotional': at('devotional'),
  'plans/run/[subscriptionId]': at('day'),
  'plans/run/[subscriptionId]/settings': at('settings'),
};

let listeners: ((event: { url: string }) => void)[] = [];
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 50)));

async function launch(url: string | null, location: string) {
  jest.spyOn(Linking, 'getInitialURL').mockResolvedValue(url);
  render(<ExpoRoot context={inMemoryContext(SCREENS)} location={location} />);
  await settle();
}

async function receive(url: string) {
  act(() => {
    for (const listener of listeners) listener({ url });
  });
  await settle();
}

const back = async () => {
  act(() => router.back());
  await settle();
};

beforeEach(async () => {
  process.env.EXPO_PUBLIC_WEB_URL = 'https://app.versemate.org';
  opened = [];
  listeners = [];
  jest.spyOn(Linking, 'addEventListener').mockImplementation((_type, listener) => {
    listeners.push(listener);
    return { remove: () => {} } as never;
  });
  await AsyncStorage.setItem('HAS_SEEN_ONBOARDING', 'true');
});

const LINKS: [string, string, Record<string, string>][] = [
  ['/plans?tab=find', '/plans', { tab: 'find' }],
  ['/plans/hope', '/plans/hope', { slug: 'hope' }],
  ['/plans/run/r1?day=2', '/plans/run/r1', { subscriptionId: 'r1', day: '2' }],
  ['/plans/run/r1/settings', '/plans/run/r1/settings', { subscriptionId: 'r1' }],
  [
    '/plans/devotional?plan=r1&day=1&seg=0',
    '/plans/devotional',
    { plan: 'r1', day: '1', seg: '0' },
  ],
  [
    '/bible/40/1?plan=r1&day=1&seg=1',
    '/bible/40/1',
    { bookId: '40', chapterNumber: '1', plan: 'r1', day: '1', seg: '1' },
  ],
];

describe.each(LINKS)('a link to %s', (link, path, params) => {
  const url = `versemate://${link}`;

  it('opens its screen once when it starts the app', async () => {
    await launch(url, link);

    expect(here).toEqual({ path, params });
    expect(opened.filter((name) => name !== 'home')).toHaveLength(path === '/plans' ? 0 : 1);
  });

  it('opens its screen when the router did not get the link in time', async () => {
    await launch(url, '/');

    expect(here).toEqual({ path, params });
  });

  it.each(['/bible/1/1', '/plans/run/r2?day=1', '/plans/devotional?plan=r2&day=9&seg=0'])(
    'opens its screen while the app is on %s',
    async (open) => {
      await launch(null, open);
      await receive(url);

      expect(here).toEqual({ path, params });
    }
  );
});

it.each([
  ['the router', (link: string) => link],
  ['only the app', () => '/'],
])('keeps the plans home under a linked plan screen that %s opened', async (_by, location) => {
  const link = '/plans/run/r1?day=2';
  await launch(`versemate://${link}`, location(link));
  await back();

  expect(here.path).toBe('/plans');
});

it.each(['/bible/40/1?plan=r1&day=1&seg=1', '/plans/devotional?plan=r1&day=1&seg=0'])(
  'goes back from %s to its day, then to the plans home',
  async (link) => {
    await launch(`versemate://${link}`, link);
    act(() => returnToPlanDay('r1', '1'));
    await settle();
    expect(here).toEqual({ path: '/plans/run/r1', params: { subscriptionId: 'r1', day: '1' } });

    await back();
    expect(here.path).toBe('/plans');
  }
);

it.each([
  ['/bible/43/3', '/bible/43/3'],
  ['/bible/43/3?verseStart=16&src=widget', '/bible/43/3'],
])('still opens the chapter of %s', async (link, path) => {
  await launch(`versemate://${link}`, link);

  expect(here.path).toBe(path);
  expect(here.params.plan).toBeUndefined();
});
