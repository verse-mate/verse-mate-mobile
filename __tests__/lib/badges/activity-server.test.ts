import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, renderHook, waitFor } from '@testing-library/react-native';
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

beforeEach(async () => {
  await AsyncStorage.clear();
  resetBadgeActivity();
  resetBadgeActivityServer();
  mockToken = null;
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

  it('counts once what this phone did again after another device sent it', async () => {
    seedBadgeActivityServer('token-a', {
      chapters_heard: [{ book_id: 43, chapter_number: 3 }],
      words_looked_up: ['G0026'],
    });
    signIn('a');
    const { result } = renderHook(() => useBadgeActivity());
    await act(() => recordChapterHeard('JHN', 3));
    await act(() => recordWordLookup('G26'));
    await act(() => syncBadgeActivity());
    expect(result.current.chaptersHeard).toHaveLength(1);
    expect(result.current.wordsLookedUp).toHaveLength(1);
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
