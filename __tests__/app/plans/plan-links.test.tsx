/** Links to the reading plans, through the real root layout and the router's own link handling */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, render, screen, waitFor } from '@testing-library/react-native';
import * as Linking from 'expo-linking';
import {
  ExpoRoot,
  router,
  useIsFocused,
  useLocalSearchParams,
  useNavigationContainerRef,
  usePathname,
} from 'expo-router';
import { inMemoryContext } from 'expo-router/build/testing-library/context-stubs';
import { HttpResponse, http } from 'msw';
import { useEffect } from 'react';
import { DeviceEventEmitter, Text } from 'react-native';
import * as RootLayout from '@/app/_layout';
import * as NativeIntent from '@/app/+native-intent';
import Start from '@/app/index';
import * as PlansLayout from '@/app/plans/_layout';
import Devotional from '@/app/plans/devotional';
import PlansHome from '@/app/plans/index';
import PlanDay from '@/app/plans/run/[subscriptionId]';
import PlanSettings from '@/app/plans/run/[subscriptionId]/settings';
import { returnToPlanDay } from '@/components/reading-plans/open-segment';
import * as Announce from '@/lib/announce';
import * as TokenStorage from '@/lib/auth/token-storage';
import { OPENED_FROM_OUTSIDE } from '@/utils/open-from-outside';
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
  forgetReadingHistory: async () => {},
}));
jest.mock('@/lib/perf', () => ({
  ...jest.requireActual('@/lib/perf'),
  installPerfSession: () => () => {},
}));
const mockTapped: { response: unknown; deliver: (response: unknown) => void } = {
  response: null,
  deliver: () => {},
};
jest.mock('expo-notifications', () => ({
  DEFAULT_ACTION_IDENTIFIER: 'tap',
  setNotificationHandler: () => {},
  PermissionStatus: { UNDETERMINED: 'undetermined' },
  IosAuthorizationStatus: { AUTHORIZED: 2, PROVISIONAL: 3, EPHEMERAL: 4 },
  getPermissionsAsync: async () => ({ status: 'denied' }),
  getAllScheduledNotificationsAsync: async () => [],
  getPresentedNotificationsAsync: async () => [],
  clearLastNotificationResponse: () => {},
  // Like the real one, which reads the tap that started the app after the first render
  useLastNotificationResponse: () => {
    const { useLayoutEffect, useState } = jest.requireActual('react');
    const [response, setResponse] = useState(undefined);
    useLayoutEffect(() => {
      mockTapped.deliver = setResponse;
      setResponse(mockTapped.response);
    }, []);
    return response;
  },
}));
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
let rootState: () => unknown = () => null;
let opened: string[] = [];
let seen: string[] = [];

const at = (name: string) =>
  function Screen() {
    const path = usePathname();
    const params = useLocalSearchParams();
    const container = useNavigationContainerRef();
    rootState = () => container.getRootState();
    useEffect(() => {
      opened.push(name);
    }, []);
    if (useIsFocused()) {
      here = { path, params };
      seen.push(path);
    }
    return <Text>{name}</Text>;
  };

const SCREENS = {
  '+native-intent': NativeIntent as never,
  _layout: RootLayout as never,
  index: at('start'),
  'bible/[bookId]/[chapterNumber]': at('chapter'),
  'jesus/life': at('life'),
  'join/[code]': at('invitation'),
  'names-of-god/[nameId]': at('name'),
  settings: at('app settings'),
  'topics/[topicId]': at('topic'),
  'plans/_layout': PlansLayout as never,
  'plans/index': at('home'),
  'plans/[slug]': at('plan'),
  'plans/shelf/[shelf]': at('list'),
  'plans/devotional': at('devotional'),
  'plans/streak': at('streak'),
  'plans/run/[subscriptionId]': at('day'),
  'plans/run/[subscriptionId]/settings': at('settings'),
};

let listeners: ((event: { url: string }) => void)[] = [];
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 50)));

async function launch(url: string | null, location: string, screens: object = SCREENS) {
  jest.spyOn(Linking, 'getInitialURL').mockResolvedValue(url);
  const app = render(<ExpoRoot context={inMemoryContext(screens as never)} location={location} />);
  await settle();
  return app;
}

async function receive(url: string) {
  for (const listener of listeners) {
    act(() => {
      listener({ url });
    });
  }
  await settle();
}

const back = async () => {
  act(() => router.back());
  await settle();
};

const tap = (data: object) => {
  mockTapped.response = {
    actionIdentifier: 'tap',
    notification: { request: { identifier: 'n1', content: { data } } },
  };
};

beforeEach(async () => {
  mockTapped.response = null;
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
  ['/plans/shelf/by-book', '/plans/shelf/by-book', { shelf: 'by-book' }],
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
    async (link, path, params) => {
      await receive(`versemate://${link}`);
      expect(here).toEqual({ path, params });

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
  ['versemate:///bible/43/3', '/bible/43/3', { bookId: '43', chapterNumber: '3', tab: 'bible' }],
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
  ['https://app.versemate.org/join/k3v9', '/join/k3v9', { code: 'k3v9' }],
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

it.each(['/bible/1/1', '/plans/run/r2?day=1'])(
  'goes straight to a linked passage while the app is on %s, through no other screen',
  async (open) => {
    await launch(null, open);
    seen = [];
    await receive('versemate:///bible/40/1?plan=r1&day=1&seg=1');

    expect(new Set(seen)).toEqual(new Set(['/bible/40/1']));
    expect(here.params).toMatchObject({ plan: 'r1', day: '1', seg: '1' });
  }
);

type State = { index: number; routes: { name: string; state?: State }[] };

/** Every screen that is open, from the first one to the one in front */
const openScreens = (state = rootState() as State): string[] =>
  state.routes
    .slice(0, state.index + 1)
    .flatMap((route) => (route.state ? openScreens(route.state) : [route.name]));

const HOME = 'index';
const CHAPTER = 'bible/[bookId]/[chapterNumber]';
const CHAIN: Record<string, string[]> = {
  '/plans': [HOME],
  '/plans/hope': [HOME, '[slug]'],
  '/plans/shelf/by-book': [HOME, 'shelf/[shelf]'],
  '/plans/run/r1?day=2': [HOME, 'run/[subscriptionId]'],
  '/plans/run/r1/settings': [HOME, 'run/[subscriptionId]/settings'],
  '/plans/devotional?plan=r1&day=1&seg=0': [HOME, 'devotional'],
  '/plans/streak': [HOME, 'streak'],
  '/bible/40/1?plan=r1&day=1&seg=1': [CHAPTER],
  '/bible/43/3': [CHAPTER],
  '/jesus/life': ['jesus/life'],
  '/join/k3v9': ['join/[code]'],
};
const CHAIN_LINKS = Object.keys(CHAIN);

describe('links one after the other', () => {
  it.each(CHAIN_LINKS)(
    'open only their own screens after a cold start on %s',
    async (first) => {
      await launch(`versemate://${first}`, first);
      expect(openScreens()).toEqual(CHAIN[first]);

      for (const second of CHAIN_LINKS) {
        for (const link of [second, first]) {
          await receive(`versemate://${link}`);
          expect([first, second, link, ...openScreens()]).toEqual([
            first,
            second,
            link,
            ...CHAIN[link],
          ]);
        }
      }
    },
    30000
  );

  it.each([
    ['a chapter', '/bible/1/1', []],
    ['the plans, opened from a chapter', '/bible/1/1', ['/plans', '/plans/run/r2?day=1']],
    ['a plan opened with no plans home', '/bible/1/1', ['/plans/run/r2?day=1', '/plans/hope']],
  ])(
    'open only their own screens over %s',
    async (_name, start, pushed) => {
      for (const link of CHAIN_LINKS) {
        const { unmount } = await launch(null, start);
        for (const href of pushed) act(() => router.push(href as never));
        await settle();
        await receive(`versemate://${link}`);
        expect([link, ...openScreens()]).toEqual([link, ...CHAIN[link]]);
        unmount();
        listeners = [];
      }
    },
    30000
  );

  it('close the full screen player, which is over every screen', async () => {
    const closed = jest.fn();
    const opened = DeviceEventEmitter.addListener(OPENED_FROM_OUTSIDE, closed);
    await launch(null, '/bible/1/1');
    await receive('versemate:///plans');
    opened.remove();

    expect(closed).toHaveBeenCalledTimes(1);
  });
});

it.each([
  ['/settings', 'settings'],
  ['/topics/t1?from=x', 'topics/[topicId]'],
])(
  'a link to %s, a screen of no plan or chapter, opens it with the Bible under it',
  async (link, name) => {
    await launch(null, '/plans/run/r2?day=1');
    await receive(`versemate://${link}`);

    expect(openScreens()).toEqual([CHAPTER, name]);
    await back();
    expect(openScreens()).toEqual([CHAPTER]);
  }
);

it.each(['versemate:///bible/99/1', 'versemate:///settings/../plans', 'versemate:////example.com'])(
  'the broken link %s opens Genesis 1',
  async (url) => {
    await launch(null, '/plans');
    await receive(url);

    expect(here.path).toBe('/bible/1/1');
  }
);

describe('a tapped notification while the app is open', () => {
  it.each([
    [{ subscriptionId: 'r1', slug: 'hope' }, [HOME, 'run/[subscriptionId]']],
    [{ deepLink: 'versemate:///bible/43/3?verseStart=16' }, [CHAPTER]],
  ])('opens only the screens of %j', async (data, screens) => {
    await launch(null, '/bible/1/1');
    act(() => router.push('/plans/run/r2?day=1'));
    await settle();
    tap(data);
    act(() => mockTapped.deliver(mockTapped.response));
    await settle();

    expect(openScreens()).toEqual(screens);
  });
});

describe('a tapped notification that starts the app', () => {
  const SCREENS_AND_START = { ...SCREENS, index: Start };

  it('opens the plan day of a plan reminder', async () => {
    tap({ subscriptionId: 'r1', slug: 'hope' });
    await launch(null, '/', SCREENS_AND_START);
    await settle();

    expect(here.path).toBe('/plans/run/r1');
    expect(openScreens()).toEqual([HOME, 'run/[subscriptionId]']);
  });

  it('opens the verse of a verse notification', async () => {
    tap({ deepLink: 'versemate:///bible/43/3?verseStart=16' });
    await launch(null, '/', SCREENS_AND_START);

    expect(here.path).toBe('/bible/43/3');
    expect(openScreens()).toEqual([CHAPTER]);
  });
});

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

    await waitFor(() => expect(here).toEqual({ path: '/plans', params: { tab: 'my' } }));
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

  it.each([
    ['signed out', RUN, null],
    ['of another account', mockRunId(99), MOCK_ACCOUNT],
  ])(
    'leaves one plans home, and nothing else, for a run %s while the app is open',
    async (_who, id, account) => {
      setMockReadingPlansAccount(account);
      await launch(null, '/bible/1/1', REAL);
      for (const [link] of ofRun(id)) {
        await receive(`versemate://${link}`);
        await waitFor(() => expect(here.path).toBe('/plans'));
        await settle();
        expect([link, ...openScreens()]).toEqual([link, HOME]);
        expect(router.canGoBack()).toBe(false);
      }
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

  describe('and the real plans home', () => {
    const WITH_HOME = { ...REAL, 'plans/index': PlansHome };
    const tabOpen = (tab: string) =>
      screen.getByTestId(`plans-tab-${tab}`).props.accessibilityState.selected;

    it('opens Find Plans in silence behind a linked plan, for a reader with no plan', async () => {
      resetMockReadingPlans();
      jest.spyOn(TokenStorage, 'getAccessToken').mockResolvedValue('saved');
      server.use(
        http.get('*/auth/session', () =>
          HttpResponse.json({ id: MOCK_ACCOUNT, email: 'a@example.com' })
        )
      );
      const announce = jest.spyOn(Announce, 'announce').mockImplementation(() => {});
      await launch('versemate:///plans/hope', '/plans/hope', WITH_HOME);
      expect(here.path).toBe('/plans/hope');

      await back();

      await waitFor(() => expect(tabOpen('find')).toBe(true));
      expect(announce).not.toHaveBeenCalled();
    });

    it('moves an open home from Find Plans to My Plans when a run needs the reader to sign in', async () => {
      setMockReadingPlansAccount(null);
      await launch(null, '/plans', WITH_HOME);
      await waitFor(() => expect(tabOpen('find')).toBe(true));

      await receive(`versemate:///plans/run/${RUN}?day=1`);

      await waitFor(() => expect(tabOpen('my')).toBe(true));
      expect(screen.getByText('Sign in to start a plan')).toBeTruthy();
    });
  });
});
