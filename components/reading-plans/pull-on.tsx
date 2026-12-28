import { type ReactElement, useMemo, useRef, useState } from 'react';
import { type GestureResponderEvent, Platform, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { Icon } from '@/components/ui/Icon';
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
export const PULL_MIN_MS = 200;
/** A finger that rests this long before moving is selecting text */
const LONG_PRESS_MS = 400;

type AreaProps = {
  /** Null while there is nothing to open, as while a tick is being saved */
  next: PullOn | null;
  isAtEnd: () => boolean;
  bottomInset?: number;
  /** The scroll view the text is in */
  children: ReactElement;
};

type Stage = 'idle' | 'pulling' | 'ready';
type Pull = { x: number; y: number; at: number; moved: boolean; stage: Stage };

function usePull(next: PullOn | null, isAtEnd: () => boolean) {
  const [stage, setStage] = useState<Stage>('idle');
  const latest = useRef({ next, isAtEnd });
  latest.current = { next, isAtEnd };
  const pull = useRef<Pull | null>(null);

  const handlers = useMemo(() => {
    const cancel = () => {
      pull.current = null;
      setStage('idle');
    };
    return {
      cancel,
      down: (fingers: number, x: number, y: number) => {
        cancel();
        if (fingers !== 1 || !latest.current.next || !latest.current.isAtEnd()) return;
        pull.current = { x, y, at: Date.now(), moved: false, stage: 'idle' };
      },
      move: (fingers: number, x: number, y: number) => {
        const now = pull.current;
        if (!now) return;
        const up = now.y - y;
        const across = Math.abs(x - now.x);
        const elapsed = Date.now() - now.at;
        if (!now.moved && Math.max(Math.abs(up), across) >= SLOP) {
          now.moved = true;
          if (across > Math.abs(up) || elapsed >= LONG_PRESS_MS) return cancel();
        }
        if (fingers !== 1) return cancel();
        if (up >= PULL_DISTANCE && up > across && elapsed >= PULL_MIN_MS) now.stage = 'ready';
        else now.stage = up >= HINT_DISTANCE ? 'pulling' : 'idle';
        setStage(now.stage);
      },
      up: () => {
        const ready = pull.current?.stage === 'ready';
        cancel();
        if (ready) latest.current.next?.onPull();
      },
    };
  }, []);

  return { stage, handlers };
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

function Area({ next, isAtEnd, bottomInset = 0, children }: AreaProps) {
  const { colors } = usePalette();
  const { stage, handlers } = usePull(next, isAtEnd);
  const ready = stage === 'ready';
  const ink = ready ? colors.onGold : colors.textPrimary;

  // The pan only watches: it never activates, so scrolling, swiping between chapters and selecting
  // text keep the touch
  const gesture = useMemo(
    () =>
      Gesture.Simultaneous(
        Gesture.Native(),
        Gesture.Pan()
          .manualActivation(true)
          .runOnJS(true)
          .onTouchesDown((e) =>
            handlers.down(e.numberOfTouches, e.allTouches[0].absoluteX, e.allTouches[0].absoluteY)
          )
          .onTouchesMove((e) =>
            handlers.move(e.numberOfTouches, e.allTouches[0].absoluteX, e.allTouches[0].absoluteY)
          )
          .onTouchesUp(handlers.up)
          .onTouchesCancelled(handlers.cancel)
      ),
    [handlers]
  );

  const follow =
    (step: 'down' | 'move') =>
    ({ nativeEvent: { touches } }: GestureResponderEvent) =>
      handlers[step](touches.length, touches[0].pageX, touches[0].pageY);

  return (
    <View
      style={styles.flex}
      // A browser takes the pointer away once it scrolls, but keeps sending touches
      {...(Platform.OS === 'web'
        ? {
            onTouchStart: follow('down'),
            onTouchMove: follow('move'),
            onTouchEnd: handlers.up,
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
          entering={FadeIn.duration(animationDurations.fast)}
          exiting={FadeOut.duration(animationDurations.fast)}
          pointerEvents="none"
          // The button says the same, and stays
          aria-hidden
          style={[styles.hint, { bottom: bottomInset + spacing.sm }]}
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
            <Text numberOfLines={1} style={[text.label, styles.label, { color: ink }]}>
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
  label: { flexShrink: 1, fontWeight: fontWeights.semibold },
});
