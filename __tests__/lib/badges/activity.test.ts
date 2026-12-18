import AsyncStorage from '@react-native-async-storage/async-storage';
import { renderHook, waitFor } from '@testing-library/react-native';
import {
  BADGE_ACTIVITY_KEY,
  recordChapterHeard,
  recordChapterRead,
  recordWordLookup,
  resetBadgeActivity,
  useBadgeActivity,
} from '@/lib/badges/activity';

beforeEach(async () => {
  await AsyncStorage.clear();
  resetBadgeActivity();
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

    const { result } = renderHook(() => useBadgeActivity());
    await waitFor(() => expect(result.current.chaptersRead).toEqual(['40:1']));
  });

  it('starts from nothing when what was saved cannot be read', async () => {
    await AsyncStorage.setItem(BADGE_ACTIVITY_KEY, 'not json');

    const { result } = renderHook(() => useBadgeActivity());
    await recordWordLookup('G0026');
    await waitFor(() => expect(result.current.wordsLookedUp).toEqual(['G0026']));
    expect(result.current.chaptersRead).toEqual([]);
  });
});
