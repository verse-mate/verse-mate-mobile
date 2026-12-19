import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { Platform } from 'react-native';
import {
  BADGE_ACTIVITY_KEY,
  BADGE_SERVER_KEY,
  deleteBadgeActivity,
  recordChapterHeard,
  recordChapterRead,
  recordWordLookup,
  resetBadgeActivity,
  setBadgeActivityOwner,
  syncBadgeActivity,
  useBadgeActivity,
} from '@/lib/badges/activity';
import {
  badgeActivityOnServer,
  failBadgeActivityServer,
  resetBadgeActivityServer,
  seedBadgeActivityServer,
} from '../../mocks/handlers/badge-activity.handlers';

let mockToken: string | null = null;

jest.mock('@/lib/auth/token-storage', () => ({
  getAccessToken: jest.fn(async () => mockToken),
}));

const signIn = (userId: string | null) => {
  mockToken = userId ? `token-${userId}` : null;
  act(() => setBadgeActivityOwner(userId));
};

const stored = async (key: string) => JSON.parse((await AsyncStorage.getItem(key)) ?? 'null');

const held = () => {
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { gate, release };
};

const holdPosts = () => {
  const realFetch = global.fetch;
  const hold = held();
  const posts: string[] = [];
  const spy = jest.spyOn(global, 'fetch').mockImplementation(async (input, init) => {
    if (init?.method === 'POST') {
      posts.push(String(init.body));
      await hold.gate;
    }
    return realFetch(input, init);
  });
  return { ...hold, posts, restore: () => spy.mockRestore() };
};

const countPosts = () => {
  const realFetch = global.fetch;
  const posts: string[] = [];
  const spy = jest.spyOn(global, 'fetch').mockImplementation((input, init) => {
    if (init?.method === 'POST') posts.push(String(init.body));
    return realFetch(input, init);
  });
  return { posts, restore: () => spy.mockRestore() };
};

beforeEach(async () => {
  await AsyncStorage.clear();
  resetBadgeActivity();
  resetBadgeActivityServer();
  mockToken = null;
});

afterEach(async () => {
  await act(() => syncBadgeActivity());
});

describe('badge activity kept with the account', () => {
  it('shows a record at once and sends it to the account', async () => {
    signIn('a');
    const { result } = renderHook(() => useBadgeActivity());
    await act(() => recordChapterRead(41, 1));
    expect(result.current.chaptersRead).toEqual(['41:1']);
    await act(() => syncBadgeActivity());
    expect(badgeActivityOnServer('token-a').chapters_read).toEqual([
      { book_id: 41, chapter_number: 1 },
    ]);
    expect(await stored(`${BADGE_ACTIVITY_KEY}:a`)).toEqual({
      chaptersRead: [],
      chaptersHeard: [],
      wordsLookedUp: [],
    });
    expect(result.current.chaptersRead).toEqual(['41:1']);
  });

  it.each([500, 404])(
    'keeps what a %i answer did not save and sends it next time',
    async (status) => {
      signIn('a');
      failBadgeActivityServer(status);
      await act(() => recordWordLookup('G0026'));
      await act(() => syncBadgeActivity());
      expect((await stored(`${BADGE_ACTIVITY_KEY}:a`)).wordsLookedUp).toEqual(['G0026']);
      failBadgeActivityServer(null);
      await act(() => syncBadgeActivity());
      expect(badgeActivityOnServer('token-a').words_looked_up).toEqual(['G0026']);
    }
  );

  it('gives up on an answer whose body never arrives, and sends again later', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
    const posts: string[] = [];
    const fetchSpy = jest.spyOn(global, 'fetch').mockImplementation(async (_input, init) => {
      if (init?.method === 'POST') posts.push(String(init.body));
      const stall = posts.length === 1 && init?.method === 'POST';
      return {
        ok: true,
        status: 200,
        json: () =>
          stall
            ? new Promise((_, reject) =>
                init?.signal?.addEventListener('abort', () => reject(new Error('aborted')))
              )
            : Promise.resolve({
                chapters_read: [{ book_id: 41, chapter_number: 1 }],
                chapters_heard: [],
                words_looked_up: [],
                rejected: {},
              }),
      } as unknown as Response;
    });
    signIn('a');
    await act(() => recordChapterRead(41, 1));
    await act(() => jest.advanceTimersByTimeAsync(20_000));
    await act(() => syncBadgeActivity());
    fetchSpy.mockRestore();
    jest.useRealTimers();
    expect(posts).toHaveLength(2);
    expect((await stored(`${BADGE_ACTIVITY_KEY}:a`)).chaptersRead).toEqual([]);
  });

  it('keeps what a send that never reached the server did not save', async () => {
    signIn('a');
    const fetchSpy = jest
      .spyOn(global, 'fetch')
      .mockRejectedValue(new TypeError('Network request failed'));
    await act(() => recordChapterRead(41, 1));
    await act(() => syncBadgeActivity());
    fetchSpy.mockRestore();
    expect((await stored(`${BADGE_ACTIVITY_KEY}:a`)).chaptersRead).toEqual(['41:1']);
  });

  it('stops counting a word the server does not accept and counts the rest of the send', async () => {
    signIn('a');
    failBadgeActivityServer(503);
    const { result } = renderHook(() => useBadgeActivity());
    await act(() => recordWordLookup('Q12'));
    await act(() => recordWordLookup('H0430'));
    expect(result.current.wordsLookedUp).toHaveLength(2);
    failBadgeActivityServer(null);
    await act(() => syncBadgeActivity());
    expect(result.current.wordsLookedUp).toEqual(['H0430']);
  });

  it('counts once what this phone did again, unsent, after another device sent it', async () => {
    await AsyncStorage.setItem(
      `${BADGE_ACTIVITY_KEY}:a`,
      JSON.stringify({ chaptersRead: [], chaptersHeard: ['JHN:3'], wordsLookedUp: ['G26'] })
    );
    seedBadgeActivityServer('token-a', {
      chapters_heard: [{ book_id: 43, chapter_number: 3 }],
      words_looked_up: ['G0026'],
    });
    failBadgeActivityServer(503, 'POST');
    signIn('a');
    const { result } = renderHook(() => useBadgeActivity());
    await act(() => syncBadgeActivity());
    expect((await stored(`${BADGE_ACTIVITY_KEY}:a`)).chaptersHeard).toEqual(['JHN:3']);
    expect(result.current.chaptersHeard).toEqual(['43:3']);
    expect(result.current.wordsLookedUp).toEqual(['G0026']);
  });

  it('does not send again what the account already has', async () => {
    seedBadgeActivityServer('token-a', { chapters_read: [{ book_id: 1, chapter_number: 1 }] });
    signIn('a');
    await act(() => syncBadgeActivity());
    const sent = countPosts();
    await act(() => recordChapterRead(1, 1));
    await act(() => syncBadgeActivity());
    sent.restore();
    expect(sent.posts).toEqual([]);
  });

  it('sends a record without being asked to', async () => {
    signIn('a');
    await act(() => recordChapterRead(41, 1));
    await waitFor(() =>
      expect(badgeActivityOnServer('token-a').chapters_read).toEqual([
        { book_id: 41, chapter_number: 1 },
      ])
    );
  });

  it('keeps what it recorded while an account switch was writing, under the account that made it', async () => {
    signIn('a');
    failBadgeActivityServer(503);
    const { result } = renderHook(() => useBadgeActivity());
    await act(() => syncBadgeActivity());
    const slowRemove = held();
    const realRemove = AsyncStorage.multiRemove;
    AsyncStorage.multiRemove = async (keys) => {
      AsyncStorage.multiRemove = realRemove;
      await slowRemove.gate;
      return realRemove(keys);
    };
    void deleteBadgeActivity('someone-else');
    let recording: Promise<void> = Promise.resolve();
    act(() => {
      recording = recordChapterRead(1, 1);
    });
    await waitFor(() => expect(result.current.chaptersRead).toEqual(['1:1']));
    signIn(null);
    slowRemove.release();
    await act(() => recording);
    expect((await stored(`${BADGE_ACTIVITY_KEY}:a`)).chaptersRead).toEqual(['1:1']);
  });

  it('sends a record made while a send is on its way, and loses neither', async () => {
    signIn('a');
    const posts = holdPosts();
    let first: Promise<void> = Promise.resolve();
    act(() => {
      first = recordChapterRead(1, 1);
    });
    await waitFor(() => expect(posts.posts).toHaveLength(1));
    await act(() => recordChapterRead(1, 2));
    posts.release();
    await act(() => first);
    await act(() => syncBadgeActivity());
    posts.restore();
    expect(badgeActivityOnServer('token-a').chapters_read).toEqual([
      { book_id: 1, chapter_number: 1 },
      { book_id: 1, chapter_number: 2 },
    ]);
    expect((await stored(`${BADGE_ACTIVITY_KEY}:a`)).chaptersRead).toEqual([]);
  });

  it('keeps nothing of an account deleted while its counts were being sent', async () => {
    signIn('a');
    failBadgeActivityServer(503);
    await act(() => recordChapterRead(1, 1));
    failBadgeActivityServer(null);
    const posts = holdPosts();
    const syncing = syncBadgeActivity();
    await waitFor(() => expect(posts.posts).toHaveLength(1));
    await act(() => deleteBadgeActivity('a'));
    posts.release();
    await act(() => syncing);
    posts.restore();
    expect(await AsyncStorage.getItem(`${BADGE_ACTIVITY_KEY}:a`)).toBeNull();
    expect(await AsyncStorage.getItem(`${BADGE_SERVER_KEY}:a`)).toBeNull();
  });

  it('keeps showing what was sent when reading the account back fails', async () => {
    signIn('a');
    failBadgeActivityServer(503, 'GET');
    const { result } = renderHook(() => useBadgeActivity());
    await act(() => recordWordLookup('G26'));
    await act(() => syncBadgeActivity());
    expect(badgeActivityOnServer('token-a').words_looked_up).toEqual(['G0026']);
    expect((await stored(`${BADGE_ACTIVITY_KEY}:a`)).wordsLookedUp).toEqual([]);
    expect(result.current.wordsLookedUp).toEqual(['G0026']);
    expect((await stored(`${BADGE_SERVER_KEY}:a`)).wordsLookedUp).toEqual(['G0026']);
  });

  it('keeps what a signed-out answer did not save', async () => {
    signIn('a');
    mockToken = null;
    await act(() => recordChapterRead(41, 1));
    await act(() => syncBadgeActivity());
    expect((await stored(`${BADGE_ACTIVITY_KEY}:a`)).chaptersRead).toEqual(['41:1']);
  });

  it('drops a send the server refuses, so the rest of the account keeps syncing', async () => {
    signIn('a');
    failBadgeActivityServer(422, 'POST');
    await act(() => recordChapterRead(1, 1));
    await act(() => syncBadgeActivity());
    expect((await stored(`${BADGE_ACTIVITY_KEY}:a`)).chaptersRead).toEqual([]);
    failBadgeActivityServer(null);
    seedBadgeActivityServer('token-a', { chapters_read: [{ book_id: 2, chapter_number: 1 }] });
    await act(() => recordChapterRead(1, 3));
    await act(() => syncBadgeActivity());
    expect(badgeActivityOnServer('token-a').chapters_read).toEqual([
      { book_id: 2, chapter_number: 1 },
      { book_id: 1, chapter_number: 3 },
    ]);
  });

  it('never sends what it cannot read, and sends the rest', async () => {
    await AsyncStorage.setItem(
      `${BADGE_ACTIVITY_KEY}:a`,
      JSON.stringify({
        chaptersRead: ['1:1', 'x:2'],
        chaptersHeard: [],
        wordsLookedUp: ['G26', `G${'1'.repeat(70)}`],
      })
    );
    signIn('a');
    await act(() => syncBadgeActivity());
    expect(badgeActivityOnServer('token-a')).toMatchObject({
      chapters_read: [{ book_id: 1, chapter_number: 1 }],
      words_looked_up: ['G0026'],
    });
    expect(await stored(`${BADGE_ACTIVITY_KEY}:a`)).toEqual({
      chaptersRead: [],
      chaptersHeard: [],
      wordsLookedUp: [],
    });
  });

  it('sends more chapters than one send takes in several sends', async () => {
    const all = Array.from(
      { length: 1500 },
      (_, i) => `${Math.floor(i / 150) + 1}:${(i % 150) + 1}`
    );
    await AsyncStorage.setItem(
      `${BADGE_ACTIVITY_KEY}:a`,
      JSON.stringify({ chaptersRead: all, chaptersHeard: [], wordsLookedUp: [] })
    );
    signIn('a');
    await act(() => syncBadgeActivity());
    expect(badgeActivityOnServer('token-a').chapters_read).toHaveLength(1500);
  });

  it('shows what another device added once it reads the account again', async () => {
    signIn('a');
    const { result } = renderHook(() => useBadgeActivity());
    await act(() => syncBadgeActivity());
    seedBadgeActivityServer('token-a', { chapters_read: [{ book_id: 45, chapter_number: 8 }] });
    await act(() => syncBadgeActivity());
    expect(result.current.chaptersRead).toEqual(['45:8']);
  });

  it('never sends one account’s counts under another, and sends them at that account’s next sign-in', async () => {
    signIn('a');
    failBadgeActivityServer(503);
    await act(() => recordChapterRead(41, 2));
    signIn(null);
    failBadgeActivityServer(null);
    signIn('b');
    await act(() => syncBadgeActivity());
    expect(badgeActivityOnServer('token-b').chapters_read).toEqual([]);
    signIn(null);
    signIn('a');
    await act(() => syncBadgeActivity());
    expect(badgeActivityOnServer('token-a').chapters_read).toEqual([
      { book_id: 41, chapter_number: 2 },
    ]);
  });

  it('shows the last counts read from the account plus what was counted since, with no connection', async () => {
    seedBadgeActivityServer('token-a', { chapters_read: [{ book_id: 1, chapter_number: 1 }] });
    signIn('a');
    await act(() => syncBadgeActivity());
    resetBadgeActivity();
    failBadgeActivityServer(503);
    signIn('a');
    const { result } = renderHook(() => useBadgeActivity());
    await act(() => recordChapterRead(1, 2));
    await waitFor(() => expect(result.current.chaptersRead).toEqual(['1:1', '1:2']));
  });

  it('forgets the account’s counts at sign-out, keeps what it has not sent, and shows only signed-out reading', async () => {
    seedBadgeActivityServer('token-a', { chapters_read: [{ book_id: 1, chapter_number: 1 }] });
    signIn('a');
    failBadgeActivityServer(503);
    await act(() => syncBadgeActivity());
    failBadgeActivityServer(null);
    await act(() => syncBadgeActivity());
    failBadgeActivityServer(503);
    await act(() => recordChapterRead(1, 2));
    signIn(null);
    const { result } = renderHook(() => useBadgeActivity());
    await act(() => recordChapterRead(8, 3));
    await waitFor(() => expect(result.current.chaptersRead).toEqual(['8:3']));
    expect(await AsyncStorage.getItem(`${BADGE_SERVER_KEY}:a`)).toBeNull();
    expect((await stored(`${BADGE_ACTIVITY_KEY}:a`)).chaptersRead).toEqual(['1:2']);
  });

  it('keeps nothing of a deleted account on the phone', async () => {
    signIn('a');
    await act(() => recordChapterRead(1, 1));
    await act(() => syncBadgeActivity());
    failBadgeActivityServer(503);
    await act(() => recordChapterRead(1, 2));
    await act(() => deleteBadgeActivity('a'));
    expect(await AsyncStorage.getItem(`${BADGE_ACTIVITY_KEY}:a`)).toBeNull();
    expect(await AsyncStorage.getItem(`${BADGE_SERVER_KEY}:a`)).toBeNull();
  });

  it('uploads what the phone counted before this update and still shows it', async () => {
    await AsyncStorage.setItem(
      `${BADGE_ACTIVITY_KEY}:a`,
      JSON.stringify({
        chaptersRead: ['1:1', '1:2', '1:3'],
        chaptersHeard: ['GEN:1'],
        wordsLookedUp: ['H0776', 'G26'],
      })
    );
    signIn('a');
    const { result } = renderHook(() => useBadgeActivity());
    await act(() => syncBadgeActivity());
    expect(badgeActivityOnServer('token-a')).toEqual({
      chapters_read: [
        { book_id: 1, chapter_number: 1 },
        { book_id: 1, chapter_number: 2 },
        { book_id: 1, chapter_number: 3 },
      ],
      chapters_heard: [{ book_id: 1, chapter_number: 1 }],
      words_looked_up: ['H0776', 'G0026'],
    });
    expect(result.current.chaptersRead).toHaveLength(3);
    expect(result.current.chaptersHeard).toHaveLength(1);
    expect(result.current.wordsLookedUp).toHaveLength(2);
  });

  it('finishes an upload of more than one send that stopped halfway', async () => {
    const words = Array.from({ length: 1500 }, (_, i) => `H${i + 1}`);
    await AsyncStorage.setItem(
      `${BADGE_ACTIVITY_KEY}:a`,
      JSON.stringify({ chaptersRead: [], chaptersHeard: [], wordsLookedUp: words })
    );
    signIn('a');
    const realFetch = global.fetch;
    let posts = 0;
    const fetchSpy = jest.spyOn(global, 'fetch').mockImplementation((input, init) => {
      if (init?.method === 'POST' && ++posts > 1) return Promise.reject(new TypeError('offline'));
      return realFetch(input, init);
    });
    await act(() => syncBadgeActivity());
    fetchSpy.mockRestore();
    expect(badgeActivityOnServer('token-a').words_looked_up).toHaveLength(1000);
    expect((await stored(`${BADGE_ACTIVITY_KEY}:a`)).wordsLookedUp).toHaveLength(500);
    await act(() => syncBadgeActivity());
    expect(badgeActivityOnServer('token-a').words_looked_up).toHaveLength(1500);
  });

  it('gives signed-out reading to the first account that signs in, and not to the next one', async () => {
    signIn(null);
    await act(() => recordChapterRead(8, 1));
    signIn('a');
    await act(() => syncBadgeActivity());
    signIn(null);
    signIn('b');
    await act(() => syncBadgeActivity());
    expect(badgeActivityOnServer('token-a').chapters_read).toEqual([
      { book_id: 8, chapter_number: 1 },
    ]);
    expect(badgeActivityOnServer('token-b').chapters_read).toEqual([]);
  });
});

describe('badge activity on the web build', () => {
  const page = new EventTarget();
  const tab = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  const realWindow = { add: window.addEventListener, remove: window.removeEventListener };
  let platform: jest.ReplaceProperty<typeof Platform.OS>;

  beforeEach(() => {
    platform = jest.replaceProperty(Platform, 'OS', 'web');
    window.addEventListener = page.addEventListener.bind(page) as typeof window.addEventListener;
    window.removeEventListener = page.removeEventListener.bind(
      page
    ) as typeof window.removeEventListener;
    Object.defineProperty(global, 'document', { value: tab, configurable: true });
  });

  afterEach(() => {
    resetBadgeActivity();
    platform.restore();
    for (const [name, real] of [
      ['addEventListener', realWindow.add],
      ['removeEventListener', realWindow.remove],
    ] as const) {
      if (real) window[name] = real;
      else Reflect.deleteProperty(window, name);
    }
    Reflect.deleteProperty(global, 'document');
  });

  const pendingWhileDown = async () => {
    signIn('a');
    failBadgeActivityServer(503);
    await act(() => recordChapterRead(1, 1));
    await act(() => syncBadgeActivity());
    failBadgeActivityServer(null);
    expect(badgeActivityOnServer('token-a').chapters_read).toEqual([]);
  };

  it('sends what was kept while offline as soon as the page is back online', async () => {
    await pendingWhileDown();
    act(() => {
      page.dispatchEvent(new Event('online'));
    });
    await waitFor(() =>
      expect(badgeActivityOnServer('token-a').chapters_read).toEqual([
        { book_id: 1, chapter_number: 1 },
      ])
    );
  });

  it('sends what an earlier visit kept once the page is back online, with nothing recorded on this visit', async () => {
    await AsyncStorage.setItem(
      `${BADGE_ACTIVITY_KEY}:a`,
      JSON.stringify({ chaptersRead: ['1:1'], chaptersHeard: [], wordsLookedUp: [] })
    );
    failBadgeActivityServer(503);
    signIn('a');
    await act(() => syncBadgeActivity());
    failBadgeActivityServer(null);
    expect(badgeActivityOnServer('token-a').chapters_read).toEqual([]);
    act(() => {
      page.dispatchEvent(new Event('online'));
    });
    await waitFor(() =>
      expect(badgeActivityOnServer('token-a').chapters_read).toEqual([
        { book_id: 1, chapter_number: 1 },
      ])
    );
  });

  it('sends what is pending when the tab comes back to the front', async () => {
    await pendingWhileDown();
    act(() => {
      tab.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() =>
      expect(badgeActivityOnServer('token-a').chapters_read).toEqual([
        { book_id: 1, chapter_number: 1 },
      ])
    );
  });
});
