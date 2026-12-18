import { deleteAllUserData } from './sqlite-manager';

type Listener = () => void;

const listeners = new Set<Listener>();

export function onOfflineUserDataForgotten(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export async function forgetOfflineUserData(): Promise<void> {
  try {
    await deleteAllUserData();
  } finally {
    for (const listener of listeners) listener();
  }
}
