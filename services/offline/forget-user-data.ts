import AsyncStorage from '@react-native-async-storage/async-storage';
import { NOTES_CONFIG } from '@/constants/notes';
import { STORAGE_KEYS } from '@/types/bible';
import {
  clearUserDataOwner,
  deleteAllUserData,
  deleteUserDataKeepingQueue,
  getUserDataOwner,
} from './sqlite-manager';
import { advanceUserDataEpoch } from './user-data-epoch';

type Listener = () => void;

const listeners = new Set<Listener>();

export function onOfflineUserDataForgotten(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

async function forgetNoteDrafts(): Promise<void> {
  const keys = await AsyncStorage.getAllKeys();
  const drafts = keys.filter((key) => key.startsWith(NOTES_CONFIG.DRAFT_STORAGE_KEY));
  if (drafts.length > 0) await AsyncStorage.multiRemove(drafts);
}

async function forgetUserData(keepQueueFor: string | null): Promise<void> {
  if (!keepQueueFor) return deleteAllUserData();
  try {
    await deleteUserDataKeepingQueue(keepQueueFor);
  } catch (error) {
    console.warn('[Offline] Could not keep the unsent changes, erasing them:', error);
    await deleteAllUserData();
  }
}

export async function forgetOfflineUserData(
  options: { keepQueueFor?: string | null; keepRecordedOwnersQueue?: boolean } = {}
): Promise<void> {
  advanceUserDataEpoch();
  const keepQueueFor =
    options.keepQueueFor ??
    (options.keepRecordedOwnersQueue ? await getUserDataOwner().catch(() => null) : null);
  const results = await Promise.allSettled([forgetUserData(keepQueueFor), forgetNoteDrafts()]);
  for (const listener of listeners) listener();
  const failure = results.find((result) => result.status === 'rejected');
  if (failure) throw failure.reason;
}

export async function adoptKeptSyncQueue(userId: string): Promise<void> {
  const owner = await getUserDataOwner();
  if (owner === null) return;
  try {
    if (owner === userId) await clearUserDataOwner();
    else await forgetOfflineUserData();
  } catch (error) {
    console.warn('[Offline] Could not settle the kept changes, erasing them:', error);
    await forgetOfflineUserData();
  }
}

export async function forgetReadingHistory(): Promise<void> {
  await AsyncStorage.multiRemove([STORAGE_KEYS.RECENT_BOOKS, STORAGE_KEYS.LAST_READ_POSITION]);
}
