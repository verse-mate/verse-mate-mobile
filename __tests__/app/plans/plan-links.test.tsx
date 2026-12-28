/** Links to the reading plans, through the real root layout and the router's own link handling */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, render, screen, waitFor } from '@testing-library/react-native';
import * as Linking from 'expo-linking';
import { ExpoRoot, router, useIsFocused, useLocalSearchParams, usePathname } from 'expo-router';
import { inMemoryContext } from 'expo-router/build/testing-library/context-stubs';
import { HttpResponse, http } from 'msw';
import { useEffect } from 'react';
import { Text } from 'react-native';
import * as RootLayout from '@/app/_layout';
import * as PlansLayout from '@/app/plans/_layout';
import Devotional from '@/app/plans/devotional';
import PlanDay from '@/app/plans/run/[subscriptionId]';
import PlanSettings from '@/app/plans/run/[subscriptionId]/settings';
import { returnToPlanDay } from '@/components/reading-plans/open-segment';
import * as TokenStorage from '@/lib/auth/token-storage';
import {
  MOCK_ACCOUNT,
  mockRunId,
  resetMockReadingPlans,
  setMockReadingPlansAccount,
} from '../../mocks/handlers/reading-plans.handlers';
import { server } from '../../mocks/server';

jest.mock('@react-native-community/netinfo', () =>
  jest.requireActual('@react-native-community/netinfo/jest/netinfo-mock')
);
jest.mock('@/lib/audio/expoAudioEngine', () => ({
  ExpoAudioEngine: jest.requireActual('@/lib/audio/stubAudioEngine').StubAudioEngine,
}));
jest.mock('@/services/offline/forget-user-data', () => ({
  adoptKeptSyncQueue: async () => {},
  forgetOfflineUserData: async () => {},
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
  'jesus/life': at('life'),
  'names-of-god/[nameId]': at('name'),
  'topics/[topicId]': at('topic'),
  'plans/_layout': PlansLayout as never,
  'plans/index': at('home'),
  'plans/[slug]': at('plan'),
  'plans/devotional': at('devotional'),
  'plans/run/[subscriptionId]': at('day'),
  'plans/run/[subscriptionId]/settings': at('settings'),
};

let listeners: ((event: { url: string }) => void)[] = [];
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 50)));

async function launch(url: string | null, location: string, screens: object = SCREENS) {
  jest.spyOn(Linking, 'getInitialURL').mockResolvedValue(url);
  render(<ExpoRoot context={inMemoryContext(screens as never)} location={location} />);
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

describe.each([
  ['the Bible', '/bible/1/1', null],
  ['the plans home', '/plans', null],
  ['the plans home opened from the Bible', '/bible/1/1', '/plans'],
  ['a run', '/plans/run/r2?day=1', null],
  ['the same run', '/plans/run/r1?day=1', null],
])('while the app is on %s', (_name, start, pushed) => {
  beforeEach(async () => {
    await launch(null, start);
    if (pushed) act(() => router.push(pushed as never));
    await settle();
  });

  it.each(LINKS.filter(([, path]) => path.startsWith('/plans/')))(
    'a link to %s has the plans home under it',
    async (link, path) => {
      await receive(`versemate://${link}`);
      expect(here.path).toBe(path);

      await back();
      expect(here.path).toBe('/plans');
    }
  );

  it('a link to the plans home opens no second one', async () => {
    await receive('versemate:///plans?tab=find');
    expect(here).toEqual({ path: '/plans', params: { tab: 'find' } });

    if (router.canGoBack()) await back();
    expect(here).not.toEqual({ path: '/plans', params: {} });
  });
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

const OTHER_LINKS: [string, string, Record<string, string>][] = [
  ['versemate:///bible/43/3', '/bible/43/3', { bookId: '43', chapterNumber: '3' }],
  [
    'https://app.versemate.org/bible/john/3?tab=summary',
    '/bible/43/3',
    { bookId: '43', chapterNumber: '3', tab: 'summary' },
  ],
  [
    'versemate:///bible/43/3?verseStart=16&src=widget',
    '/bible/43/3',
    { bookId: '43', chapterNumber: '3', verse: '16', src: 'widget' },
  ],
  ['versemate:///jesus/life', '/jesus/life', {}],
  ['versemate:///names-of-god/elohim', '/names-of-god/elohim', { nameId: 'elohim' }],
  ['https://app.versemate.org/topic/events/the-flood', '/topics/t1', { topicId: 't1' }],
];

it.each(OTHER_LINKS)(
  'the link %s still opens its screen when it starts the app',
  async (url, path, params) => {
    server.use(http.get('*/topics/*', () => HttpResponse.json({ topic_id: 't1' })));
    await launch(url, '/');
    await waitFor(() => expect(here).toEqual({ path, params }));
  }
);

it.each(['/bible/43/3', '/jesus/life', '/names-of-god/elohim'])(
  'a link to %s still opens its screen while the app is on a plan',
  async (link) => {
    await launch(null, '/plans/run/r2?day=1');
    await receive(`versemate://${link}`);
    expect(here.path).toBe(link);
  }
);

describe('a link to a run, on the real plan screens', () => {
  const RUN = mockRunId(1);
  const REAL = {
    ...SCREENS,
    'plans/devotional': Devotional,
    'plans/run/[subscriptionId]': PlanDay,
    'plans/run/[subscriptionId]/settings': PlanSettings,
  };
  const ofRun = (id: string): [string][] => [
    [`/plans/run/${id}?day=1`],
    [`/plans/run/${id}/settings`],
    [`/plans/devotional?plan=${id}&day=1&seg=0`],
  ];

  beforeEach(async () => {
    here = { path: '', params: {} };
    resetMockReadingPlans();
    await fetch('http://localhost:4000/reading-plans/me', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slug: 'gospels-in-30-days', today: '2026-12-08' }),
    });
  });

  it.each(ofRun(RUN))('sends a signed-out reader of %s to the plans home', async (link) => {
    setMockReadingPlansAccount(null);
    await launch(`versemate://${link}`, link, REAL);

    await waitFor(() => expect(here).toEqual({ path: '/plans', params: {} }));
  });

  it.each(ofRun(mockRunId(99)))(
    'says on the plans home that %s is not a run of the reader, with nothing under it',
    async (link) => {
      await launch(`versemate://${link}`, link, REAL);

      await waitFor(() =>
        expect(here).toEqual({ path: '/plans', params: { notice: 'no-longer-followed' } })
      );
      expect(router.canGoBack()).toBe(false);
    }
  );

  it('waits for a saved session that is slow to come back', async () => {
    setMockReadingPlansAccount(null);
    jest.spyOn(TokenStorage, 'getAccessToken').mockResolvedValue('saved');
    let answer = () => {};
    const answered = new Promise<void>((resolve) => {
      answer = resolve;
    });
    server.use(
      http.get('*/auth/session', async () => {
        await answered;
        setMockReadingPlansAccount(MOCK_ACCOUNT);
        return HttpResponse.json({ id: MOCK_ACCOUNT, email: 'a@example.com' });
      })
    );
    const link = `/plans/run/${RUN}?day=1`;
    await launch(`versemate://${link}`, link, REAL);
    await screen.findByText('Retry');
    answer();

    await screen.findByTestId('plan-day-strip', {}, { timeout: 10000 });
    expect(here.path).not.toBe('/plans');
  }, 20000);
});
