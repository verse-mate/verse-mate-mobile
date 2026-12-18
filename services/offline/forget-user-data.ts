import AsyncStorage from '@react-native-async-storage/async-storage';
import { NOTES_CONFIG } from '@/constants/notes';
import { STORAGE_KEYS } from '@/types/bible';
import { deleteAllUserData } from './sqlite-manager';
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

export async function forgetOfflineUserData(): Promise<void> {
  advanceUserDataEpoch();
  const results = await Promise.allSettled([deleteAllUserData(), forgetNoteDrafts()]);
  for (const listener of listeners) listener();
  const failure = results.find((result) => result.status === 'rejected');
  if (failure) throw failure.reason;
}

export async function forgetReadingHistory(): Promise<void> {
  await AsyncStorage.multiRemove([STORAGE_KEYS.RECENT_BOOKS, STORAGE_KEYS.LAST_READ_POSITION]);
}
