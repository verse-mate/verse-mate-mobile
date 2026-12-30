import { planActionFailureMessage } from '@/lib/reading-plans/errors';

describe('an action that never reached the server', () => {
  it.each([
    ['a browser', new TypeError('Failed to fetch')],
    ['a phone', new Error('fetch failed: The Internet connection appears to be offline.')],
  ])('says there is no connection on %s', (_, error) => {
    expect(planActionFailureMessage('tick', error)).toBe('reading_plans.errors.offlineAction');
  });

  it('does not blame the connection for a failure inside the app', () => {
    expect(planActionFailureMessage('tick', new Error('storage is full'))).toBe(
      'reading_plans.errors.tickFailed'
    );
  });
});
