import { type ReactElement, useMemo, useRef, useState } from 'react';
import { type GestureResponderEvent, Platform, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  FadeOut,
  runOnJS,
  type SharedValue,
  useSharedValue,
} from 'react-native-reanimated';
import { Icon } from '@/components/ui/Icon';
import { useCoveredBottom } from '@/contexts/BottomBarInsetContext';
import {
  animationDurations,
  fontWeights,
  iconSizes,
  pageSpecs,
  radii,
  shadowsOf,
  spacing,
} from '@/theme/tokens';
import { text, usePalette } from './ui';

export type PullOn = { label: string; onPull: () => void };

const SLOP = 10;
const HINT_DISTANCE = 24;
export const PULL_DISTANCE = 96;
/** Quicker than this is a flick, which scrolls and never pulls */
export const PULL_MIN_MS = 300;
/** A finger that rests this long before moving is selecting text */
const LONG_PRESS_MS = 400;

type AreaProps = {
  /** Null while there is nothing to open, as while a tick is being saved */
  next: PullOn | null;
  scrollY: SharedValue<number>;
  /** Whether the text is at its end when scrolled this far */
  isAtEnd: (scrollY: number) => boolean;
  bottomInset?: number;
  /** The scroll view the text is in */
  children: ReactElement;
};

type Stage = 'idle' | 'pulling' | 'ready';
type Pull = { x: number; y: number; at: number; moved: boolean; far: boolean };

function usePull(next: PullOn | null, isAtEnd: AreaProps['isAtEnd']) {
  const [stage, setStage] = useState<Stage>('idle');
  const latest = useRef({ next, isAtEnd });
  latest.current = { next, isAtEnd };
  const pull = useRef<Pull | null>(null);
  // Read on the UI thread, so a finger that is only scrolling costs the JS thread nothing
  const watching = useSharedValue(false);

  const handlers = useMemo(() => {
    const cancel = () => {
      pull.current = null;
      watching.set(false);
      setStage('idle');
    };
    return {
      cancel,
      down: (fingers: number, x: number, y: number, at: number, scrollY: number) => {
        if (fingers !== 1 || !latest.current.next || !latest.current.isAtEnd(scrollY)) {
          return cancel();
        }
        pull.current = { x, y, at, moved: false, far: false };
        // Again, after the touch before it: its late cancel would stop this one being watched
        watching.set(true);
      },
      move: (fingers: number, x: number, y: number, at: number) => {
        const now = pull.current;
        if (!now) return;
        const up = now.y - y;
        const across = Math.abs(x - now.x);
        const elapsed = at - now.at;
        if (!now.moved && Math.max(Math.abs(up), across) >= SLOP) {
          now.moved = true;
          if (across > Math.abs(up) || elapsed >= LONG_PRESS_MS) return cancel();
        }
        if (fingers !== 1) return cancel();
        now.far = up >= PULL_DISTANCE && up > across;
        if (now.far && elapsed >= PULL_MIN_MS) setStage('ready');
        else setStage(up >= HINT_DISTANCE ? 'pulling' : 'idle');
      },
      up: (at: number) => {
        const now = pull.current;
        const ready = !!now?.far && at - now.at >= PULL_MIN_MS;
        cancel();
        if (ready) latest.current.next?.onPull();
      },
    };
  }, [watching]);

  return { stage, watching, handlers };
}

/**
 * Pulling on past the end of a plan's reading goes on to what comes next, as its button does.
 *
 * A pull is one finger that starts with the text already at its end and is let go past
 * PULL_DISTANCE. A scroll or a fling that only reaches the end started before it, so it never
 * counts, and sliding back before letting go calls it off. Outside a plan `next` is left unset and
 * the scroll view is all there is.
 */
export function PullOnArea({ next, ...area }: Omit<AreaProps, 'next'> & { next?: PullOn | null }) {
  return next === undefined ? area.children : <Area next={next} {...area} />;
}

function Area({ next, scrollY, isAtEnd, bottomInset = 0, children }: AreaProps) {
  const { colors } = usePalette();
  const { stage, watching, handlers } = usePull(next, isAtEnd);
  const clear = Math.max(bottomInset, useCoveredBottom());
  const ready = stage === 'ready';
  const ink = ready ? colors.onGold : colors.textPrimary;

  // It only watches and never activates, so scrolling, swiping between chapters and selecting text
  // keep the touch. On iOS that takes a manual gesture: a pan told to wait for its activation stays
  // undecided until the finger lifts, and the chapter and back swipes wait with it. The time and the
  // scroll are read on the UI thread, as the finger moves: read on a busy JS thread, a flick would
  // look slow and a scroll would look already at the end
  const gesture = useMemo(() => {
    const { down, move, up, cancel } = handlers;
    return Gesture.Simultaneous(
      Gesture.Native(),
      (Platform.OS === 'ios' ? Gesture.Manual() : Gesture.Pan().manualActivation(true))
        .onTouchesDown((e) => {
          'worklet';
          watching.set(true);
          const [touch] = e.allTouches;
          runOnJS(down)(
            e.numberOfTouches,
            touch.absoluteX,
            touch.absoluteY,
            Date.now(),
            scrollY.value
          );
        })
        .onTouchesMove((e) => {
          'worklet';
          if (!watching.get()) return;
          const [touch] = e.allTouches;
          runOnJS(move)(e.numberOfTouches, touch.absoluteX, touch.absoluteY, Date.now());
        })
        .onTouchesUp(() => {
          'worklet';
          runOnJS(up)(Date.now());
        })
        .onTouchesCancelled(() => {
          'worklet';
          runOnJS(cancel)();
        })
    );
  }, [handlers, scrollY, watching]);

  return (
    <View
      style={styles.flex}
      // A browser takes the pointer away once it scrolls, but keeps sending touches
      {...(Platform.OS === 'web'
        ? {
            onTouchStart: ({ nativeEvent: { touches }, timeStamp }: GestureResponderEvent) =>
              handlers.down(
                touches.length,
                touches[0].pageX,
                touches[0].pageY,
                timeStamp,
                scrollY.value
              ),
            onTouchMove: ({ nativeEvent: { touches }, timeStamp }: GestureResponderEvent) =>
              handlers.move(touches.length, touches[0].pageX, touches[0].pageY, timeStamp),
            onTouchEnd: ({ timeStamp }: GestureResponderEvent) => handlers.up(timeStamp),
            onTouchCancel: handlers.cancel,
          }
        : null)}
    >
      {Platform.OS === 'web' ? (
        children
      ) : (
        <GestureDetector gesture={gesture}>{children}</GestureDetector>
      )}
      {next && stage !== 'idle' ? (
        <Animated.View
          // No fade in: on Android it at times leaves the hint unseen for the whole pull
          exiting={FadeOut.duration(animationDurations.fast)}
          pointerEvents="none"
          // The button says the same, and stays
          aria-hidden
          style={[styles.hint, { bottom: clear + spacing.sm }]}
          testID="plan-pull-hint"
        >
          <View
            style={[
              styles.pill,
              shadowsOf(colors).floating,
              {
                backgroundColor: ready ? colors.gold : colors.backgroundElevated,
                borderColor: ready ? colors.gold : colors.borderSecondary,
              },
            ]}
          >
            <Icon name={ready ? 'checkmark' : 'chevron-up'} size={iconSizes.small} color={ink} />
            <Text numberOfLines={2} style={[text.label, styles.label, { color: ink }]}>
              {next.label}
            </Text>
          </View>
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hint: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    paddingHorizontal: pageSpecs.sidePadding,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radii.full,
    borderWidth: 1,
  },
  label: { flexShrink: 1, fontWeight: fontWeights.semibold, textAlign: 'center' },
});
