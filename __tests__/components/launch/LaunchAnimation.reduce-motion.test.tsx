/**
 * With Reduce Motion on, the wordmark does not draw itself: it is simply there, finished, for the
 * a second, and then the app shows. The animation library skips every wait when Reduce Motion is
 * on, so a hold written as a plain animation delay ends at once and the wordmark is never seen.
 */
import { act, render } from '@testing-library/react-native';

// The animation library reads the phone's setting once, when it is first loaded, so the setting
// is switched on before the component (and with it the library) is loaded below
(globalThis as Record<string, unknown>)._REANIMATED_IS_REDUCED_MOTION = true;
const { LaunchAnimation, LAUNCH_FADE_MS, LAUNCH_STILL_MS } =
  require('@/components/launch/LaunchAnimation') as typeof import('@/components/launch/LaunchAnimation');

jest.mock('@/contexts/ThemeContext', () => {
  const { colors } = jest.requireActual('@/theme/tokens');
  return { useTheme: () => ({ colors: colors.dark, mode: 'dark' }) };
});

describe('LaunchAnimation with Reduce Motion on', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());
  afterAll(() => {
    (globalThis as Record<string, unknown>)._REANIMATED_IS_REDUCED_MOTION = undefined;
  });

  it('is told by the library that Reduce Motion is on', () => {
    const { useReducedMotion } = require('react-native-reanimated');
    expect(useReducedMotion()).toBe(true);
  });

  it('keeps the finished wordmark up for a second', () => {
    const onDone = jest.fn();
    render(<LaunchAnimation playing onDone={onDone} />);
    act(() => {
      jest.advanceTimersByTime(LAUNCH_STILL_MS - 100);
    });
    expect(onDone).not.toHaveBeenCalled();
  });

  it('then shows the app, without waiting out the length of the animation', () => {
    const onDone = jest.fn();
    render(<LaunchAnimation playing onDone={onDone} />);
    act(() => {
      // The still time and the fade, and nothing for the drawing that did not happen
      jest.advanceTimersByTime(LAUNCH_STILL_MS + LAUNCH_FADE_MS + 100);
    });
    expect(onDone).toHaveBeenCalled();
  });
});
