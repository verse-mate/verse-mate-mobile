import { onlineManager } from '@tanstack/react-query';

let lastLocalId = 0;

export function newLocalId(): number {
  lastLocalId = Math.max(Date.now(), lastLocalId + 1);
  return lastLocalId;
}

export function isWritingOffline(isOnline: boolean): boolean {
  return !isOnline || !onlineManager.isOnline();
}
