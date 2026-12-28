import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useEffect } from 'react';
import { Platform, ScrollView, StyleSheet, Text } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import type { SharedValue } from 'react-native-reanimated';
import { type PullOn, PullOnArea } from '@/components/reading-plans/pull-on';
import {
  BottomBarInsetProvider,
  useReportAudioDockHeight,
  useReportBottomBarInset,
} from '@/contexts/BottomBarInsetContext';
import { spacing } from '@/theme/tokens';
import { cancelTouch, deliberatePull, hasPull, pull, releaseTouch } from '../../utils/pull-on';

jest.mock('expo-router', () => ({
  useFocusEffect: (effect: () => void) => jest.requireActual('react').useEffect(effect, [effect]),
}));

let mockLateJs: (() => void)[] | null = null;
jest.mock('react-native-reanimated', () =>
  Object.defineProperties(
    {},
    {
      ...Object.getOwnPropertyDescriptors(jest.requireActual('react-native-reanimated')),
      runOnJS: {
        enumerable: true,
        value:
          (call: (...args: unknown[]) => void) =>
          (...args: unknown[]) =>
            mockLateJs ? mockLateJs.push(() => call(...args)) : call(...args),
      },
    }
  )
);

const onPull = jest.fn();
const scrollY = { value: 100 } as SharedValue<number>;

function show(next: PullOn | null | undefined = { label: 'Next: Luke 2', onPull }) {
  render(
    <PullOnArea next={next} scrollY={scrollY} isAtEnd={(y) => y >= 100}>
      <ScrollView>
        <Text>The text</Text>
      </ScrollView>
    </PullOnArea>
  );
}

function Bottom({ dock, bar }: { dock: number; bar: number }) {
  const reportBar = useReportBottomBarInset();
  const reportDock = useReportAudioDockHeight();
  useEffect(() => {
    reportBar(bar + 64, bar);
    reportDock(dock);
  }, [reportBar, reportDock, dock, bar]);
  return null;
}

beforeEach(() => {
  jest.clearAllMocks();
  scrollY.value = 100;
});

const hint = () => screen.queryByTestId('plan-pull-hint', { includeHiddenElements: true });

describe('pulling on past the end of a reading', () => {
  it('goes on once, when the finger lets go', async () => {
    show();

    await pull(deliberatePull, { release: false });
    expect(onPull).not.toHaveBeenCalled();
    await pull(deliberatePull);
    expect(onPull).toHaveBeenCalledTimes(1);
  });

  it('names what comes next while pulling, and stops once let go', async () => {
    show();
    expect(hint()).toBeNull();

    await pull([{ y: 560 }], { release: false });
    expect(hint()).toHaveTextContent(/Next: Luke 2/);
    await pull([{ y: 560 }]);
    expect(hint()).toBeNull();
    expect(onPull).not.toHaveBeenCalled();
  });

  it('does nothing when the scroll that reached the end started before it', async () => {
    scrollY.value = 0;
    show();

    const reachesTheEnd = pull(deliberatePull);
    scrollY.value = 100;
    await reachesTheEnd;

    expect(onPull).not.toHaveBeenCalled();
  });

  it.each([
    ['a flick', [{ y: 480, at: 80 }]],
    ['a flick on a slow phone', [{ y: 480, at: 240 }]],
    ['a pull that slides back before letting go', [...deliberatePull, { y: 590 }]],
    ['a short drag', [{ y: 580 }, { y: 540 }, { y: 510, at: 400 }]],
    ['a drag down', [{ y: 620 }, { y: 720 }, { y: 760, at: 400 }]],
    [
      'a sideways swipe to another chapter',
      [
        { y: 595, x: 40 },
        { y: 480, x: 60, at: 400 },
      ],
    ],
    ['a second finger', [{ y: 560 }, { y: 520, fingers: 2 }, { y: 480 }]],
    ['a long press that selects text', [{ y: 580, at: 500 }, { y: 480 }]],
  ])('does nothing on %s', async (_what, moves) => {
    show();

    await pull(moves);

    expect(onPull).not.toHaveBeenCalled();
  });

  it('is called off when the system takes the touch away', async () => {
    show();
    await pull(deliberatePull, { release: false });

    await cancelTouch();

    expect(hint()).toBeNull();
    expect(onPull).not.toHaveBeenCalled();
  });

  it('still goes on when the app was busy with the flick before it', async () => {
    show();
    await pull([], { release: false });

    mockLateJs = [];
    await releaseTouch();
    await pull([], { release: false });
    const late = mockLateJs;
    mockLateJs = null;
    await act(async () => {
      for (const call of late) call();
    });
    await pull(deliberatePull, { pressed: true });

    expect(onPull).toHaveBeenCalledTimes(1);
  });

  it('does nothing while there is nothing to open', async () => {
    show(null);

    await pull(deliberatePull);

    expect(onPull).not.toHaveBeenCalled();
    expect(hint()).toBeNull();
  });

  it('holds back neither a chapter swipe nor the edge swipe on an iPhone', () => {
    show();
    const [, watcher] = screen.UNSAFE_getByType(GestureDetector as never).props.gesture.gestures;
    expect(watcher.onTouchesDown).toHaveBeenCalled();
    expect(watcher.manualActivation).toBeUndefined();
  });

  it.each([
    ['the audio player', { dock: 100, bar: 0 }, 100],
    ['a progress bar grown with the text size', { dock: 0, bar: 48 }, 48],
    ['the audio player on top of the progress bar', { dock: 66, bar: 17 }, 83],
    ['the safe area when nothing is there', { dock: 0, bar: 0 }, 34],
  ])('keeps the hint above %s', async (_what, { dock, bar }, clear) => {
    render(
      <BottomBarInsetProvider>
        <Bottom dock={dock} bar={bar} />
        <PullOnArea
          next={{ label: 'Next: Luke 2', onPull }}
          scrollY={scrollY}
          isAtEnd={() => true}
          bottomInset={34}
        >
          <ScrollView />
        </PullOnArea>
      </BottomBarInsetProvider>
    );

    await pull([{ y: 560 }], { release: false });

    expect(StyleSheet.flatten(hint()?.props.style).bottom).toBe(clear + spacing.sm);
  });

  it('is not there at all outside a plan', () => {
    render(
      <PullOnArea scrollY={scrollY} isAtEnd={() => true}>
        <ScrollView />
      </PullOnArea>
    );
    expect(hasPull()).toBe(false);
  });
});

describe('pulling on in a browser', () => {
  const platform = Platform.OS;
  beforeEach(() => {
    Platform.OS = 'web';
  });
  afterEach(() => {
    Platform.OS = platform;
  });

  const at = (timeStamp: number, y: number, fingers = 1) => ({
    timeStamp,
    nativeEvent: { touches: Array.from({ length: fingers }, () => ({ pageX: 0, pageY: y })) },
  });

  it.each([
    ['a deliberate pull', 400, 1, 1],
    ['a flick', 80, 1, 0],
    ['a second finger', 400, 2, 0],
  ])('goes on or not with %s', (_what, end, fingers, times) => {
    show();
    const text = screen.UNSAFE_getByType(ScrollView);

    fireEvent(text, 'touchStart', at(0, 600));
    fireEvent(text, 'touchMove', at(end / 2, 560));
    fireEvent(text, 'touchMove', at(end, 480, fingers));
    fireEvent(text, 'touchEnd', at(end, 480, 0));

    expect(onPull).toHaveBeenCalledTimes(times);
  });
});
