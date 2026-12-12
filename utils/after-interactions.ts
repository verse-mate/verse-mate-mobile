export type AfterInteractionsHandle = { cancel: () => void };

export const MAX_IDLE_WAIT_MS = 500;

export function runAfterInteractions(task: () => void): AfterInteractionsHandle {
  if (typeof globalThis.requestIdleCallback === 'function') {
    const id = globalThis.requestIdleCallback(() => task(), { timeout: MAX_IDLE_WAIT_MS });
    return { cancel: () => globalThis.cancelIdleCallback?.(id) };
  }
  const timer = setTimeout(task, 0);
  return { cancel: () => clearTimeout(timer) };
}
