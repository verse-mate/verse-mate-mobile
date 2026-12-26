import { act, render } from '@testing-library/react-native';
import { NavigationContext } from 'expo-router/react-navigation';
import type { ComponentProps } from 'react';
import { Text } from 'react-native';
import { Private } from '@/components/ui/Private';
import { watchRecorder } from '@/lib/analytics/recording';

const posthog = {
  isSessionReplayActive: jest.fn(async () => true),
  startSessionRecording: jest.fn(async () => {}),
  stopSessionRecording: jest.fn(async () => {}),
  onFeatureFlags: jest.fn(),
};
const { startSessionRecording: start, stopSessionRecording: stop } = posthog;
let forget: () => void;

const Secrets = ({ words = [] }: { words?: string[] }) =>
  words.map((word) => (
    <Private key={word}>
      <Text>{word}</Text>
    </Private>
  ));

const flagsLoad = () => posthog.onFeatureFlags.mock.calls[0][0]();
const secondsPass = (seconds: number) => act(() => jest.advanceTimersByTimeAsync(seconds * 1000));

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  posthog.isSessionReplayActive.mockResolvedValue(true);
  posthog.onFeatureFlags.mockReturnValue(() => {});
  forget = watchRecorder(posthog);
});
afterEach(() => {
  jest.runAllTimers();
  forget();
  jest.useRealTimers();
});

it('stops the recording while private words are shown, and goes on once the last ones left', async () => {
  const screen = render(<Secrets words={['one', 'two']} />);
  expect(stop).toHaveBeenCalled();

  screen.rerender(<Secrets words={['two']} />);
  await secondsPass(5);
  expect(start).not.toHaveBeenCalled();

  screen.rerender(<Secrets />);
  await secondsPass(0.5);
  expect(start).not.toHaveBeenCalled();
  await secondsPass(0.5);
  expect(start).toHaveBeenCalledTimes(1);
});

it('does not start a recording that was not on', async () => {
  posthog.isSessionReplayActive.mockResolvedValue(false);
  flagsLoad();
  const screen = render(<Secrets words={['one']} />);
  screen.rerender(<Secrets />);
  await secondsPass(5);

  expect(start).not.toHaveBeenCalled();
});

it('records after a private screen the app opened on, where the recorder could not start', async () => {
  posthog.isSessionReplayActive.mockResolvedValue(false);
  const screen = render(<Secrets words={['one']} />);
  flagsLoad();
  screen.rerender(<Secrets />);
  await secondsPass(1);

  expect(start).toHaveBeenCalledTimes(1);
});

it('stays stopped when other private words follow at once', async () => {
  const screen = render(<Secrets words={['one']} />);
  screen.rerender(<Secrets />);
  screen.rerender(<Secrets words={['two']} />);
  await secondsPass(5);

  expect(start).not.toHaveBeenCalled();
  screen.unmount();
});

it('goes on after private words that came back before the recorder was on again', async () => {
  let recording = true;
  posthog.isSessionReplayActive.mockImplementation(async () => recording);
  stop.mockImplementation(async () => {
    recording = false;
  });
  const screen = render(<Secrets words={['one']} />);
  await secondsPass(1);
  screen.rerender(<Secrets />);
  await secondsPass(1);
  expect(start).toHaveBeenCalledTimes(1);

  screen.rerender(<Secrets words={['two']} />);
  await secondsPass(1);
  start.mockImplementation(async () => {
    recording = true;
  });
  screen.rerender(<Secrets />);
  await secondsPass(1);
  expect(start).toHaveBeenCalledTimes(2);
});

it('goes on after private words that came back while the recorder was starting', async () => {
  let started = () => {};
  start.mockImplementationOnce(
    () =>
      new Promise((done) => {
        started = done;
      })
  );
  const screen = render(<Secrets words={['one']} />);
  await secondsPass(1);
  screen.rerender(<Secrets />);
  await secondsPass(1);
  screen.rerender(<Secrets words={['two']} />);
  await secondsPass(1);
  started();
  await secondsPass(1);

  screen.rerender(<Secrets />);
  await secondsPass(1);
  expect(start).toHaveBeenCalledTimes(2);
});

it('stops a recorder that starts by itself while private words are shown', () => {
  const screen = render(<Secrets words={['one']} />);
  stop.mockClear();
  flagsLoad();
  expect(stop).toHaveBeenCalledTimes(1);

  forget();
  stop.mockClear();
  forget = watchRecorder(posthog);
  expect(stop).toHaveBeenCalledTimes(1);
  screen.unmount();
});

describe('a private screen with others opened on top', () => {
  type Listener = (event?: { data: { closing: boolean } }) => void;
  const covered = async () => {
    const listeners: Record<string, Listener> = {};
    let focused = true;
    const navigation = {
      isFocused: () => focused,
      addListener: (event: string, listener: Listener) => {
        listeners[event] = listener;
        return () => {};
      },
    } as unknown as ComponentProps<typeof NavigationContext.Provider>['value'];
    render(
      <NavigationContext.Provider value={navigation}>
        <Secrets words={['one']} />
      </NavigationContext.Provider>
    );
    focused = false;
    listeners.blur();
    await secondsPass(1);
    expect(start).toHaveBeenCalledTimes(1);
    jest.clearAllMocks();
    return {
      swipeStarts: () => listeners.transitionStart({ data: { closing: false } }),
      comesBack: () => {
        focused = true;
        listeners.focus();
      },
    };
  };

  it('is recorded while covered, and not any more on the way back', async () => {
    const { comesBack } = await covered();
    comesBack();
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it('is not recorded from the first touch of a swipe back', async () => {
    const { swipeStarts, comesBack } = await covered();
    swipeStarts();
    expect(stop).toHaveBeenCalledTimes(1);

    await secondsPass(5);
    comesBack();
    await secondsPass(30);
    expect(start).not.toHaveBeenCalled();
  });

  it('is recorded while covered again after a swipe that was given up', async () => {
    const { swipeStarts } = await covered();
    swipeStarts();
    await secondsPass(9);
    expect(start).not.toHaveBeenCalled();

    await secondsPass(2);
    expect(start).toHaveBeenCalledTimes(1);
  });
});
