import { act, screen } from '@testing-library/react-native';
import { GestureDetector } from 'react-native-gesture-handler';

type Touch = { y: number; x?: number; at?: number; fingers?: number };

const pans = (scrollView?: string) =>
  screen
    .UNSAFE_queryAllByType(GestureDetector as never)
    .filter((detector) => !scrollView || detector.findAllByProps({ testID: scrollView }).length > 0)
    .map((detector) => detector.props.gesture.gestures?.[1])
    .filter((pan) => pan?.onTouchesDown?.mock.calls.length);

export const hasPull = () => pans().length > 0;

const touch = (step: string, on: string | undefined, { x = 0, y, fingers = 1 }: Touch) =>
  act(async () =>
    pans(on)[0][step].mock.calls[0][0]({
      numberOfTouches: fingers,
      allTouches: [{ absoluteX: x, absoluteY: y }],
    })
  );

export const cancelTouch = () => touch('onTouchesCancelled', undefined, { y: 0 });

export const releaseTouch = () => touch('onTouchesUp', undefined, { y: 0 });

export async function pull(
  moves: Touch[],
  {
    release = true,
    pressed = false,
    on,
  }: { release?: boolean; pressed?: boolean; on?: string } = {}
) {
  const start = Date.now();
  let at = 0;
  const now = jest.spyOn(Date, 'now').mockImplementation(() => start + at);
  try {
    if (!pressed) await touch('onTouchesDown', on, { y: 600 });
    for (const move of moves) {
      at = move.at ?? at + 100;
      await touch('onTouchesMove', on, move);
    }
    if (release) await touch('onTouchesUp', on, moves[moves.length - 1]);
  } finally {
    now.mockRestore();
  }
}

export const deliberatePull: Touch[] = [{ y: 580 }, { y: 540 }, { y: 480 }];
