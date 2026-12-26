import { render } from '@testing-library/react-native';
import { NavigationContext } from 'expo-router/react-navigation';
import type { ComponentProps } from 'react';
import { Text } from 'react-native';
import { Private } from '@/components/ui/Private';
import { watchRecorder } from '@/lib/analytics/recording';

const posthog = {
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

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  posthog.onFeatureFlags.mockReturnValue(() => {});
  forget = watchRecorder(posthog);
});
afterEach(() => {
  jest.runAllTimers();
  forget();
  jest.useRealTimers();
});

it('stops the recording while private words are shown, and goes on once the last ones left', () => {
  const screen = render(<Secrets words={['one', 'two']} />);
  expect(stop).toHaveBeenCalled();

  screen.rerender(<Secrets words={['two']} />);
  jest.advanceTimersByTime(5000);
  expect(start).not.toHaveBeenCalled();

  screen.rerender(<Secrets />);
  jest.advanceTimersByTime(500);
  expect(start).not.toHaveBeenCalled();
  jest.advanceTimersByTime(500);
  expect(start).toHaveBeenCalledTimes(1);
});

it('stays stopped when other private words follow at once', () => {
  const screen = render(<Secrets words={['one']} />);
  screen.rerender(<Secrets />);
  screen.rerender(<Secrets words={['two']} />);
  jest.advanceTimersByTime(5000);

  expect(start).not.toHaveBeenCalled();
  screen.unmount();
});

it('stops a recorder that starts by itself while private words are shown', () => {
  const screen = render(<Secrets words={['one']} />);
  stop.mockClear();
  posthog.onFeatureFlags.mock.calls[0][0]();
  expect(stop).toHaveBeenCalledTimes(1);

  forget();
  stop.mockClear();
  forget = watchRecorder(posthog);
  expect(stop).toHaveBeenCalledTimes(1);
  screen.unmount();
});

it('records the screens opened on top of a private one, and stops on the way back', () => {
  const listeners: Record<string, () => void> = {};
  const navigation = {
    isFocused: () => true,
    addListener: (event: string, listener: () => void) => {
      listeners[event] = listener;
      return () => {};
    },
  } as unknown as ComponentProps<typeof NavigationContext.Provider>['value'];
  const screen = render(
    <NavigationContext.Provider value={navigation}>
      <Secrets words={['one']} />
    </NavigationContext.Provider>
  );
  listeners.blur();
  jest.advanceTimersByTime(1000);
  expect(start).toHaveBeenCalledTimes(1);

  stop.mockClear();
  listeners.focus();
  expect(stop).toHaveBeenCalledTimes(1);
  screen.unmount();
});
