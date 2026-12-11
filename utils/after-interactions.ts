export type AfterInteractionsHandle = { cancel: () => void };

export function runAfterInteractions(task: () => void): AfterInteractionsHandle {
  if (typeof globalThis.requestIdleCallback === 'function') {
    const id = globalThis.requestIdleCallback(() => task());
    return { cancel: () => globalThis.cancelIdleCallback?.(id) };
  }
  const timer = setTimeout(task, 0);
  return { cancel: () => clearTimeout(timer) };
}
