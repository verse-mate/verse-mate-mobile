import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  forgetOfflineUserData,
  forgetReadingHistory,
  onOfflineUserDataForgotten,
} from '../forget-user-data';
import { deleteAllUserData } from '../sqlite-manager';
import { currentUserDataEpoch } from '../user-data-epoch';

jest.mock('../sqlite-manager', () => ({
  deleteAllUserData: jest.fn(),
}));

describe('forgetOfflineUserData', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    (deleteAllUserData as jest.Mock).mockResolvedValue(undefined);
    await AsyncStorage.clear();
  });

  it('removes unsaved note drafts and keeps every other stored value', async () => {
    await AsyncStorage.multiSet([
      ['note_draft_1-1_new', 'half a note'],
      ['note_draft_43-3_17', 'an edit'],
      ['versemate:offline:auto_sync_enabled', 'true'],
    ]);

    await forgetOfflineUserData();

    expect(await AsyncStorage.getItem('note_draft_1-1_new')).toBeNull();
    expect(await AsyncStorage.getItem('note_draft_43-3_17')).toBeNull();
    expect(await AsyncStorage.getItem('versemate:offline:auto_sync_enabled')).toBe('true');
  });

  it('moves the epoch on before the stored data is deleted', async () => {
    const before = currentUserDataEpoch();
    let epochAtDelete = before;
    (deleteAllUserData as jest.Mock).mockImplementation(async () => {
      epochAtDelete = currentUserDataEpoch();
    });

    await forgetOfflineUserData();

    expect(epochAtDelete).toBe(before + 1);
  });

  it('tells listeners once the stored data is gone', async () => {
    const events: string[] = [];
    (deleteAllUserData as jest.Mock).mockImplementation(async () => {
      events.push('deleted');
    });
    const stop = onOfflineUserDataForgotten(() => events.push('told'));

    await forgetOfflineUserData();

    expect(events).toEqual(['deleted', 'told']);
    stop();
  });

  it('waits for the delete before telling listeners when the drafts cannot be read', async () => {
    const events: string[] = [];
    let finishDelete: () => void = () => {};
    (deleteAllUserData as jest.Mock).mockReturnValue(
      new Promise<void>((resolve) => {
        finishDelete = () => {
          events.push('deleted');
          resolve();
        };
      })
    );
    jest.spyOn(AsyncStorage, 'getAllKeys').mockRejectedValueOnce(new Error('storage unavailable'));
    const stop = onOfflineUserDataForgotten(() => events.push('told'));

    const forgetting = forgetOfflineUserData();
    await new Promise((resolve) => setImmediate(resolve));
    expect(events).toEqual([]);
    finishDelete();

    await expect(forgetting).rejects.toThrow('storage unavailable');
    expect(events).toEqual(['deleted', 'told']);
    stop();
  });

  it('tells listeners even when the delete fails, and still rejects', async () => {
    const listener = jest.fn();
    const stop = onOfflineUserDataForgotten(listener);
    (deleteAllUserData as jest.Mock).mockRejectedValue(new Error('database is locked'));

    await expect(forgetOfflineUserData()).rejects.toThrow('database is locked');

    expect(listener).toHaveBeenCalledTimes(1);
    stop();
  });

  it('stops telling a listener that unsubscribed', async () => {
    const listener = jest.fn();
    const stop = onOfflineUserDataForgotten(listener);
    stop();

    await forgetOfflineUserData();

    expect(listener).not.toHaveBeenCalled();
  });
});

describe('forgetReadingHistory', () => {
  it('forgets the recently viewed books and the last read position, and keeps other values', async () => {
    await AsyncStorage.multiSet([
      ['@verse-mate/recent-books', '[{"bookId":43,"timestamp":1}]'],
      ['@verse-mate/last-read-position', '{"bookId":43,"chapterNumber":3}'],
      ['versemate:offline:auto_sync_enabled', 'true'],
    ]);

    await forgetReadingHistory();

    expect(await AsyncStorage.getItem('@verse-mate/recent-books')).toBeNull();
    expect(await AsyncStorage.getItem('@verse-mate/last-read-position')).toBeNull();
    expect(await AsyncStorage.getItem('versemate:offline:auto_sync_enabled')).toBe('true');
  });
});
