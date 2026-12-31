import { render } from '@testing-library/react-native';
import * as mockReact from 'react';
import { AppState, type AppStateStatus, Platform } from 'react-native';
import type * as Timings from '@/lib/analytics/app-timings';
import type * as Interceptors from '@/lib/api/client-interceptors';
import type * as Support from '@/lib/api/support';

const mockTrack = jest.fn();
let mockEnabled = true;
jest.mock('@/lib/analytics/analytics', () => ({
  analytics: { isEnabled: () => mockEnabled, track: (...args: unknown[]) => mockTrack(...args) },
}));
let mockUpdates: { isEmbeddedLaunch: boolean; updateId: string | null };
jest.mock('expo-updates', () => mockUpdates);

let timings: typeof Timings;
let support: typeof Support & typeof Interceptors;
let changeAppState: (state: AppStateStatus) => void;
let clock: number;
let renderCost = 0;
let drawn = true;

const sent = () => mockTrack.mock.calls.map(([event, properties]) => ({ event, ...properties }));

function launch(platform: 'ios' | 'android' | 'web' = 'ios') {
  mockTrack.mockClear();
  mockEnabled = true;
  clock = 1_000;
  Object.assign(globalThis, { nativePerformanceNow: () => clock, __BUNDLE_START_TIME__: 1_000 });
  Platform.OS = platform;
  jest.isolateModules(() => {
    jest.doMock('react', () => mockReact);
    const reactNative = require('react-native');
    jest.spyOn(reactNative.AppState, 'addEventListener').mockImplementation((_, listener) => {
      changeAppState = listener as typeof changeAppState;
      return { remove: () => {} };
    });
    timings = require('@/lib/analytics/app-timings');
    support = { ...require('@/lib/api/support'), ...require('@/lib/api/client-interceptors') };
  });
}

type Reader = {
  inView: number;
  mounted: number[];
  textOnScreen?: boolean;
  failed?: boolean;
  source?: 'device' | 'network';
};

const Page = ({ chapter, source }: { chapter: number; source: 'device' | 'network' }) => {
  const textShown = timings.useChapterText(timings.chapterKey(43, chapter), source);
  mockReact.useEffect(() => {
    if (drawn) textShown();
  });
  return null;
};

const Reader = ({
  inView,
  mounted,
  textOnScreen = true,
  failed = false,
  source = 'network',
}: Reader) => {
  timings.useChapterInView(43, inView, { textOnScreen, failed });
  clock += renderCost;
  return mounted.map((chapter) => <Page key={chapter} chapter={chapter} source={source} />);
};

const openReader = (first: Reader) => {
  const view = render(<Reader {...first} />);
  return (next: Reader) => view.rerender(<Reader {...next} />);
};

beforeEach(() => {
  mockUpdates = { isEmbeddedLaunch: true, updateId: null };
  renderCost = 0;
  drawn = true;
  launch();
  timings.appRevealed();
});

afterAll(() => {
  Object.assign(globalThis, { nativePerformanceNow: undefined, __BUNDLE_START_TIME__: undefined });
  jest.restoreAllMocks();
  AppState.currentState = 'active';
});

describe('a cold start', () => {
  it('is timed once, until the first chapter shows its text', () => {
    const show = openReader({ inView: 3, mounted: [] });
    clock += 1_800;
    show({ inView: 3, mounted: [3] });
    changeAppState('background');
    changeAppState('active');
    show({ inView: 3, mounted: [] });
    show({ inView: 3, mounted: [3] });
    expect(sent()).toEqual([
      { event: 'app_timing', name: 'start', ms: 1_800, release: 'embedded' },
    ]);
  });

  it('lasts until the launch screen no longer covers the text', () => {
    launch();
    openReader({ inView: 3, mounted: [3] });
    expect(sent()).toEqual([]);
    clock += 900;
    timings.appRevealed();
    expect(sent()).toMatchObject([{ name: 'start', ms: 900 }]);
  });

  it('is not timed when the app opened on another screen, or on the insight', () => {
    timings.stopAwaitingChapter();
    openReader({ inView: 3, mounted: [3] });
    expect(sent().map(({ name }) => name)).toEqual(['chapter']);
    launch();
    timings.appRevealed();
    const show = openReader({ inView: 3, mounted: [3], textOnScreen: false });
    show({ inView: 3, mounted: [3] });
    expect(sent()).toEqual([]);
  });

  it('is not timed when the app went to the background meanwhile', () => {
    const show = openReader({ inView: 3, mounted: [] });
    changeAppState('background');
    clock += 60_000;
    changeAppState('active');
    show({ inView: 3, mounted: [3] });
    expect(sent()).toEqual([]);
  });

  it('is not timed from a start behind the scenes, as a widget refresh', () => {
    clock += 3_600_000;
    changeAppState('active');
    openReader({ inView: 3, mounted: [3] });
    expect(sent().map(({ name }) => name)).toEqual(['chapter']);
  });

  it('names the update that is running', () => {
    mockUpdates = { isEmbeddedLaunch: false, updateId: 'update-1' };
    launch();
    timings.appRevealed();
    openReader({ inView: 3, mounted: [3] });
    expect(sent()).toMatchObject([{ name: 'start', release: 'update-1' }]);
  });
});

describe('moving to a chapter', () => {
  const openedAtThree = () => {
    const show = openReader({ inView: 3, mounted: [3] });
    mockTrack.mockClear();
    return show;
  };

  it('is timed until its text shows, with where the text came from', () => {
    const show = openedAtThree();
    show({ inView: 9, mounted: [3] });
    clock += 700;
    show({ inView: 9, mounted: [9], source: 'device' });
    expect(sent()).toEqual([
      { event: 'app_timing', name: 'chapter', ms: 700, source: 'device', release: 'embedded' },
    ]);
  });

  it('is not over while the page is there without its text', () => {
    const show = openedAtThree();
    drawn = false;
    show({ inView: 9, mounted: [9] });
    clock += 350;
    expect(sent()).toEqual([]);
    drawn = true;
    show({ inView: 9, mounted: [9] });
    expect(sent()).toMatchObject([{ name: 'chapter', ms: 350 }]);
  });

  it('takes no time when the chapter was prepared, and the neighbours leave nothing', () => {
    const show = openedAtThree();
    show({ inView: 3, mounted: [2, 3, 4] });
    expect(sent()).toEqual([]);
    clock += 5_000;
    show({ inView: 4, mounted: [2, 3, 4] });
    show({ inView: 4, mounted: [3, 4, 5] });
    expect(sent()).toMatchObject([{ name: 'chapter', ms: 0 }]);
  });

  it('counts the drawing of the screen too', () => {
    const show = openedAtThree();
    show({ inView: 4, mounted: [3, 4] });
    mockTrack.mockClear();
    renderCost = 300;
    show({ inView: 3, mounted: [3, 4] });
    expect(sent()).toMatchObject([{ name: 'chapter', ms: 300 }]);
  });

  it('waits again for a chapter whose text was taken away', () => {
    const show = openedAtThree();
    show({ inView: 9, mounted: [9] });
    mockTrack.mockClear();
    show({ inView: 3, mounted: [] });
    expect(sent()).toEqual([]);
    clock += 400;
    show({ inView: 3, mounted: [3] });
    expect(sent()).toMatchObject([{ name: 'chapter', ms: 400 }]);
  });

  it('is not answered by the text of a reader left underneath', () => {
    openReader({ inView: 3, mounted: [3, 4] });
    mockTrack.mockClear();
    const show = openReader({ inView: 4, mounted: [] });
    expect(sent()).toEqual([]);
    clock += 600;
    show({ inView: 4, mounted: [4] });
    expect(sent()).toMatchObject([{ name: 'chapter', ms: 600 }]);
  });

  it('is timed again in a reader once the one above it has closed', () => {
    const below = openReader({ inView: 3, mounted: [3, 4] });
    const above = render(<Reader inView={9} mounted={[9]} />);
    above.unmount();
    mockTrack.mockClear();
    below({ inView: 4, mounted: [3, 4] });
    expect(sent()).toMatchObject([{ name: 'chapter', ms: 0 }]);
    clock += 300_000;
    below({ inView: 4, mounted: [] });
    below({ inView: 4, mounted: [4] });
    expect(sent()).toHaveLength(1);
  });

  it('is timed in a new reader when the old one closes after it opened', () => {
    const old = render(<Reader inView={3} mounted={[3]} />);
    mockTrack.mockClear();
    const show = openReader({ inView: 9, mounted: [] });
    old.unmount();
    clock += 500;
    show({ inView: 9, mounted: [9] });
    expect(sent()).toMatchObject([{ name: 'chapter', ms: 500 }]);
  });

  it('leaves nothing for a chapter left before its text showed', () => {
    const show = openedAtThree();
    show({ inView: 9, mounted: [3] });
    clock += 500;
    show({ inView: 12, mounted: [3] });
    clock += 200;
    show({ inView: 12, mounted: [9, 12] });
    expect(sent()).toMatchObject([{ name: 'chapter', ms: 200 }]);
  });

  it('leaves nothing when interrupted, failed or turned to the insight', () => {
    const show = openedAtThree();
    show({ inView: 9, mounted: [3] });
    changeAppState('background');
    show({ inView: 9, mounted: [9] });
    show({ inView: 10, mounted: [9] });
    show({ inView: 10, mounted: [9], failed: true });
    show({ inView: 10, mounted: [10] });
    show({ inView: 11, mounted: [10] });
    show({ inView: 11, mounted: [10], textOnScreen: false });
    show({ inView: 11, mounted: [11] });
    expect(sent()).toEqual([]);
  });
});

describe('answers from the API', () => {
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });

  const ask = async (
    answer: (request: Request) => Promise<Response>,
    options: { signal?: AbortSignal; throwOnError?: boolean } = {}
  ) => {
    const { createClient } = require('@/src/api/generated/client');
    const client = createClient({ baseUrl: 'http://localhost:4000', fetch: answer });
    timings.timeAnswers(client);
    return client
      .get({
        url: '/plan-groups/invitations/{code}',
        path: { code: 'SECRETCODE' },
        query: { q: 'secretword' },
        ...options,
      })
      .catch(() => {});
  };

  it('are timed to their end by route pattern, with nothing of the address', async () => {
    await ask(async () => {
      clock += 40;
      const answer = json({});
      const read = answer.json.bind(answer);
      answer.json = async () => {
        clock += 9_000;
        return read();
      };
      return answer;
    });
    await ask(async () => json({}, 500), { throwOnError: true });
    await ask(async () => {
      const answer = json({});
      answer.json = answer.text = () => Promise.reject(new TypeError('cut off'));
      return answer;
    });
    const route = '/plan-groups/invitations/{code}';
    expect(sent()).toEqual([
      expect.objectContaining({ name: 'api', route, method: 'GET', status: 200, ms: 9_040 }),
      expect.objectContaining({ name: 'api', route, method: 'GET', status: 500 }),
      expect.objectContaining({ name: 'api', route, method: 'GET', status: 0 }),
    ]);
    expect(JSON.stringify(sent())).not.toMatch(/SECRETCODE|secretword/);
  });

  it('count as failed when none comes or the time limit passes, not when the person left', async () => {
    const never = () => Promise.reject(new TypeError('Network request failed'));
    await ask(never);
    const limit = new AbortController();
    limit.abort(timings.timeLimitReached());
    const left = new AbortController();
    left.abort();
    for (const { signal } of [limit, left]) await ask(never, { signal });
    expect(sent().map(({ status }) => status)).toEqual([0, 0]);
  });

  it('are not recorded when the app was in the background meanwhile', async () => {
    await ask(async () => {
      changeAppState('background');
      clock += 60_000;
      changeAppState('active');
      return json({});
    });
    changeAppState('background');
    clock += 1;
    await ask(async () => {
      clock += 60_000;
      changeAppState('active');
      return json({});
    });
    clock += 1;
    await ask(async () => json({}));
    expect(sent()).toHaveLength(1);
  });

  it('name a support conversation by its pattern, through the client the app uses', async () => {
    const asked: string[] = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (request: Request) => {
      asked.push(new URL(request.url).pathname);
      return json({ messages: [] });
    }) as typeof fetch;
    try {
      support.setupClientInterceptors();
      await support.getSupportMessages('conversation-7');
      await support.postSupportMessage('conversation-7', 'hello');
    } finally {
      globalThis.fetch = realFetch;
    }
    const address = '/support/conversations/conversation-7/messages';
    expect(asked).toEqual([address, address]);
    expect(sent().map(({ route, method }) => `${method} ${route}`)).toEqual([
      'GET /support/conversations/{id}/messages',
      'POST /support/conversations/{id}/messages',
    ]);
  });

  it('stop being recorded after 50 in one app start', async () => {
    for (let i = 0; i < 51; i += 1) await ask(async () => json({}));
    expect(sent()).toHaveLength(50);
  });

  it('are not recorded by the web build or with analytics off', async () => {
    launch('web');
    await ask(async () => json({}));
    expect(sent()).toEqual([]);
    launch();
    mockEnabled = false;
    await ask(async () => json({}));
    expect(sent()).toEqual([]);
  });
});
