import { runAfterInteractions } from '@/utils/after-interactions';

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
});
