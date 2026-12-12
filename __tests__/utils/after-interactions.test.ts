import { MAX_IDLE_WAIT_MS, runAfterInteractions } from '@/utils/after-interactions';

describe('runAfterInteractions', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('runs the task on a later turn, not synchronously', () => {
    const task = jest.fn();
    runAfterInteractions(task);
    expect(task).not.toHaveBeenCalled();
    jest.runAllTimers();
    expect(task).toHaveBeenCalledTimes(1);
  });

  it('never runs a task cancelled before it fired', () => {
    const task = jest.fn();
    const handle = runAfterInteractions(task);
    handle.cancel();
    jest.runAllTimers();
    expect(task).not.toHaveBeenCalled();
  });

  describe('where the runtime has idle callbacks, as on devices and in browsers', () => {
    let idle: { callback: () => void; options?: { timeout?: number } } | undefined;
    const requestIdleCallback = jest.fn((callback: () => void, options?: { timeout?: number }) => {
      idle = { callback, options };
      return 42;
    });
    const cancelIdleCallback = jest.fn();

    beforeEach(() => {
      idle = undefined;
      requestIdleCallback.mockClear();
      cancelIdleCallback.mockClear();
      Object.assign(globalThis, { requestIdleCallback, cancelIdleCallback });
    });
    afterEach(() => {
      Reflect.deleteProperty(globalThis, 'requestIdleCallback');
      Reflect.deleteProperty(globalThis, 'cancelIdleCallback');
    });

    it('runs the task when the runtime is idle, waiting no longer than the cap', () => {
      const task = jest.fn();
      runAfterInteractions(task);
      jest.runAllTimers();
      expect(task).not.toHaveBeenCalled();
      expect(idle?.options?.timeout).toBe(MAX_IDLE_WAIT_MS);
      idle?.callback();
      expect(task).toHaveBeenCalledTimes(1);
    });

    it('cancels the pending idle callback', () => {
      runAfterInteractions(jest.fn()).cancel();
      expect(cancelIdleCallback).toHaveBeenCalledWith(42);
    });
  });
});
