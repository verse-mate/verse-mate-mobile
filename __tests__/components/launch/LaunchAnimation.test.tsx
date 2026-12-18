/**
 * The launch animation covers the whole app, so the thing that must never break is that it goes
 * away: after the animation and its hold, and not before the launch screen has been hidden.
 */
import { act, render, screen } from '@testing-library/react-native';
import {
  LAUNCH_ANIMATION_MS,
  LAUNCH_FADE_MS,
  LAUNCH_HOLD_MS,
  LAUNCH_PAUSE_MS,
  LaunchAnimation,
} from '@/components/launch/LaunchAnimation';

jest.mock('@/contexts/ThemeContext', () => {
  const { colors } = jest.requireActual('@/theme/tokens');
  return { useTheme: () => ({ colors: colors.dark, mode: 'dark' }) };
});

describe('LaunchAnimation', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('covers the app and waits while the launch screen is still up', () => {
    const onDone = jest.fn();
    render(<LaunchAnimation playing={false} onDone={onDone} />);
    // It is hidden from screen readers: there is nothing in it to read
    expect(screen.getByTestId('launch-animation', { includeHiddenElements: true })).toBeTruthy();
    act(() => {
      jest.advanceTimersByTime(LAUNCH_ANIMATION_MS + LAUNCH_HOLD_MS + 5000);
    });
    expect(onDone).not.toHaveBeenCalled();
  });

  it('is not done before the animation and its hold are over', () => {
    const onDone = jest.fn();
    render(<LaunchAnimation playing onDone={onDone} />);
    act(() => {
      jest.advanceTimersByTime(LAUNCH_PAUSE_MS + LAUNCH_ANIMATION_MS + LAUNCH_HOLD_MS - 100);
    });
    expect(onDone).not.toHaveBeenCalled();
  });

  it('reports done once the animation, the hold and the fade are over', () => {
    const onDone = jest.fn();
    render(<LaunchAnimation playing onDone={onDone} />);
    act(() => {
      jest.advanceTimersByTime(LAUNCH_ANIMATION_MS + LAUNCH_HOLD_MS + 2000);
    });
    expect(onDone).toHaveBeenCalled();
  });

  it('stays blank for 0.4 seconds, draws for 1.5, holds for 0.45, fades in 0.25', () => {
    expect(LAUNCH_PAUSE_MS).toBe(400);
    expect(LAUNCH_ANIMATION_MS).toBe(1500);
    expect(LAUNCH_HOLD_MS).toBe(450);
    expect(LAUNCH_FADE_MS).toBe(250);
  });
});
