import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import {
  BADGE_ACTIVITY_KEY,
  BADGE_GUEST_KEY,
  deleteBadgeActivity,
  recordChapterHeard,
  recordChapterRead,
  recordWordLookup,
  resetBadgeActivity,
  setBadgeActivityOwner,
  useBadgeActivity,
} from '@/lib/badges/activity';

const signedOutIds = async () =>
  Object.values(JSON.parse((await AsyncStorage.getItem(BADGE_GUEST_KEY)) ?? '{}')).flat();

beforeEach(async () => {
  await AsyncStorage.clear();
  resetBadgeActivity();
  setBadgeActivityOwner('a');
});

describe('badge activity kept on the phone', () => {
  it('counts each chapter, heard chapter and word once', async () => {
    await recordChapterRead(1, 1);
    await recordChapterRead(1, 1);
    await recordChapterRead(1, 2);
    await recordChapterHeard('GEN', 1);
    await recordWordLookup('H0776');
    await recordWordLookup('H0776');

    const { result } = renderHook(() => useBadgeActivity());
    await waitFor(() => expect(result.current.chaptersRead).toEqual(['1:1', '1:2']));
    expect(result.current.chaptersHeard).toEqual(['GEN:1']);
    expect(result.current.wordsLookedUp).toEqual(['H0776']);
  });

  it('is still there after the app starts again', async () => {
    await recordChapterRead(40, 1);
    resetBadgeActivity();
    setBadgeActivityOwner('a');

    const { result } = renderHook(() => useBadgeActivity());
    await waitFor(() => expect(result.current.chaptersRead).toEqual(['40:1']));
  });

  it('starts from nothing when what was saved cannot be read', async () => {
    await AsyncStorage.setItem(`${BADGE_ACTIVITY_KEY}:a`, 'not json');

    const { result } = renderHook(() => useBadgeActivity());
    await recordWordLookup('G0026');
    await waitFor(() => expect(result.current.wordsLookedUp).toEqual(['G0026']));
    expect(result.current.chaptersRead).toEqual([]);
  });

  it('keeps each account to its own counts across a switch and back', async () => {
    await recordWordLookup('H0776');
    const { result } = renderHook(() => useBadgeActivity());
    await waitFor(() => expect(result.current.wordsLookedUp).toEqual(['H0776']));

    act(() => setBadgeActivityOwner(null));
    await waitFor(() => expect(result.current.wordsLookedUp).toEqual([]));
    act(() => setBadgeActivityOwner('b'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(result.current.wordsLookedUp).toEqual([]);
    await recordChapterRead(1, 1);

    act(() => setBadgeActivityOwner('a'));
    await waitFor(() => expect(result.current.wordsLookedUp).toEqual(['H0776']));
    expect(result.current.chaptersRead).toEqual([]);
    expect(JSON.parse((await AsyncStorage.getItem(`${BADGE_ACTIVITY_KEY}:b`)) ?? '{}')).toEqual(
      expect.objectContaining({ chaptersRead: ['1:1'] })
    );
  });

  it('gives what was counted signed out once to the next account that signs in', async () => {
    setBadgeActivityOwner(null);
    await recordWordLookup('H0776');
    await recordChapterRead(1, 1);
    await recordWordLookup('G0026');
    setBadgeActivityOwner('a');
    await recordWordLookup('G0026');

    const { result } = renderHook(() => useBadgeActivity());
    await waitFor(() => expect(result.current.wordsLookedUp).toEqual(['H0776', 'G0026']));
    expect(result.current.chaptersRead).toEqual(['1:1']);
    expect(await signedOutIds()).toEqual([]);

    act(() => setBadgeActivityOwner(null));
    await waitFor(() => expect(result.current.wordsLookedUp).toEqual([]));
    act(() => setBadgeActivityOwner('b'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(result.current.wordsLookedUp).toEqual([]);
  });

  it('hands the signed-out counts over at sign in even when no badge is on screen', async () => {
    setBadgeActivityOwner(null);
    await recordWordLookup('H0776');
    setBadgeActivityOwner('a');

    await waitFor(async () =>
      expect(JSON.parse((await AsyncStorage.getItem(`${BADGE_ACTIVITY_KEY}:a`)) ?? '{}')).toEqual(
        expect.objectContaining({ wordsLookedUp: ['H0776'] })
      )
    );
    expect(await signedOutIds()).toEqual([]);
  });

  it('gives the signed-out counts to one account only when two sign in back to back', async () => {
    setBadgeActivityOwner(null);
    await recordWordLookup('H0776');
    setBadgeActivityOwner('a');
    setBadgeActivityOwner('b');
    await recordChapterRead(1, 1);

    expect(JSON.parse((await AsyncStorage.getItem(`${BADGE_ACTIVITY_KEY}:b`)) ?? '{}')).toEqual(
      expect.objectContaining({ wordsLookedUp: [] })
    );
    expect(JSON.parse((await AsyncStorage.getItem(`${BADGE_ACTIVITY_KEY}:a`)) ?? '{}')).toEqual(
      expect.objectContaining({ wordsLookedUp: ['H0776'] })
    );
  });

  it('keeps the account own counts when what was saved signed out cannot be read', async () => {
    await recordWordLookup('H0776');
    setBadgeActivityOwner(null);
    await AsyncStorage.setItem(BADGE_GUEST_KEY, 'not json');
    setBadgeActivityOwner('a');

    const { result } = renderHook(() => useBadgeActivity());
    await waitFor(() => expect(result.current.wordsLookedUp).toEqual(['H0776']));
  });

  it('does not move an account counts to the signed-out bucket at log out', async () => {
    await recordWordLookup('H0776');
    setBadgeActivityOwner(null);
    setBadgeActivityOwner('b');

    const { result } = renderHook(() => useBadgeActivity());
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(result.current.wordsLookedUp).toEqual([]);
    expect(await signedOutIds()).toEqual([]);
  });

  it('does not show a count still being read once the account has changed', async () => {
    await recordWordLookup('H0776');
    resetBadgeActivity();
    setBadgeActivityOwner('a');
    const { result } = renderHook(() => useBadgeActivity());

    setBadgeActivityOwner('b');
    await recordWordLookup('G0026');

    await waitFor(() => expect(result.current.wordsLookedUp).toEqual(['G0026']));
    expect(JSON.parse((await AsyncStorage.getItem(`${BADGE_ACTIVITY_KEY}:b`)) ?? '{}')).toEqual(
      expect.objectContaining({ wordsLookedUp: ['G0026'] })
    );
  });

  it('keeps a count in flight when the same account is set again', async () => {
    const { result } = renderHook(() => useBadgeActivity());
    const pending = recordWordLookup('H0776');
    setBadgeActivityOwner('a');
    await pending;

    await waitFor(() => expect(result.current.wordsLookedUp).toEqual(['H0776']));
  });

  it('drops a count still waiting to be saved once the account has changed', async () => {
    await recordWordLookup('H0776');
    resetBadgeActivity();
    setBadgeActivityOwner('a');

    const pending = recordWordLookup('G0026');
    setBadgeActivityOwner('b');
    await pending;

    expect(await AsyncStorage.getItem(`${BADGE_ACTIVITY_KEY}:b`)).toBeNull();
    expect(JSON.parse((await AsyncStorage.getItem(`${BADGE_ACTIVITY_KEY}:a`)) ?? '{}')).toEqual(
      expect.objectContaining({ wordsLookedUp: ['H0776'] })
    );
  });

  it('counts nothing for a deleted account, nor for the signed-out bucket, until it signs out', async () => {
    await recordWordLookup('H0776');
    await deleteBadgeActivity('a');

    await recordWordLookup('G0026');
    setBadgeActivityOwner(null);

    expect(await AsyncStorage.getItem(`${BADGE_ACTIVITY_KEY}:a`)).toBeNull();
    expect(await signedOutIds()).toEqual([]);
  });

  it('deletes only the deleted account counts, on screen and on the phone', async () => {
    await recordWordLookup('H0776');
    setBadgeActivityOwner('b');
    await recordWordLookup('G0026');
    setBadgeActivityOwner('a');
    const { result } = renderHook(() => useBadgeActivity());
    await waitFor(() => expect(result.current.wordsLookedUp).toEqual(['H0776']));

    const pending = recordWordLookup('H0001');
    await act(() => deleteBadgeActivity('a'));
    await pending;

    expect(result.current.wordsLookedUp).toEqual([]);
    expect(await AsyncStorage.getItem(`${BADGE_ACTIVITY_KEY}:a`)).toBeNull();
    expect(await AsyncStorage.getItem(`${BADGE_ACTIVITY_KEY}:b`)).not.toBeNull();
  });
});
