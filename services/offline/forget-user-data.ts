import AsyncStorage from '@react-native-async-storage/async-storage';
import { NOTES_CONFIG } from '@/constants/notes';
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
  try {
    await Promise.all([deleteAllUserData(), forgetNoteDrafts()]);
  } finally {
    for (const listener of listeners) listener();
  }
}
