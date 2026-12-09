let queue: Promise<void> = Promise.resolve();

export function withOfflineWriteLock<T>(work: () => Promise<T> | T): Promise<T> {
  const result = queue.then(work);
  queue = result.then(
    () => undefined,
    () => undefined
  );
  return result;
}
