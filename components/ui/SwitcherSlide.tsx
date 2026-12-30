/**
 * SwitcherSlide
 *
 * How the gold selected pill of every tab switcher moves: it stretches towards the tab that was
 * tapped, then its back edge follows on a soft spring and settles into place. Any switcher built
 * as "tabs in a row on a track" can use it:
 *
 *   const slide = useSwitcherSlide(selectedIndex, tabs.length);
 *
 *   <View style={track}>
 *     <SwitcherIndicator slide={slide} color={colors.gold} />
 *     {tabs.map((tab, index) => (
 *       <Pressable onLayout={slide.onTabLayout(index)}
 *                  style={[tabStyle, selected && !slide.ready && goldBackground]}>
 *         <SwitcherLabel slide={slide} index={index} ... />
 *
 * The pill takes the place and width of the selected tab, whatever the tabs' widths. Until the
 * tabs have been measured (`slide.ready`), the switcher keeps painting the selected tab itself,
 * so there is never a frame without a selected tab.
 *
 * The pill's two edges are tracked as tab positions (0 = first tab, 1 = second, 0.5 = halfway),
 * not pixels, so a tab that changes width while the pill is moving does not disturb the motion.
 * `stretchTo` and `tabCoverage` are exported for switchers that draw their own pill (the chapter
 * tabs), so they move the same way.
 */

import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import {
  type LayoutChangeEvent,
  type StyleProp,
  StyleSheet,
  type TextProps,
  type TextStyle,
} from 'react-native';
import Animated, {
  Easing,
  interpolateColor,
  type SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { animations, pillSpecs } from '@/theme/tokens';

const LEAD_MS = animations.tabSlide.duration;
const TRAIL_DELAY_MS = animations.tabSlide.trailDelay;
const TRAIL_SPRING = animations.tabSlide.spring;
const MAX_OVERSHOOT = animations.tabSlide.overshoot;

/**
 * The back edge's spring for a move of `distance` points. The token's spring overshoots by a share
 * of the distance, which is a squeeze on the narrow header toggle but a bounce across a full-width
 * switcher; past `overshoot` points the damping rises so the edge passes its place by no more.
 * Unknown distances (0) keep the token's spring.
 */
export function trailSpring(distance: number) {
  'worklet';
  const { damping, stiffness, mass } = TRAIL_SPRING;
  const critical = 2 * Math.sqrt(stiffness * mass);
  const zeta = damping / critical;
  if (!(distance > 0) || zeta >= 1) return TRAIL_SPRING;
  // An under-damped spring passes its target by this share of the distance travelled
  const share = Math.exp((-Math.PI * zeta) / Math.sqrt(1 - zeta * zeta));
  const allowed = MAX_OVERSHOOT / distance;
  if (share <= allowed) return TRAIL_SPRING;
  const ln = Math.log(allowed);
  return { damping: (critical * -ln) / Math.sqrt(Math.PI * Math.PI + ln * ln), stiffness, mass };
}

/**
 * Send the pill to tab `index`: the edge facing that tab goes first and eases out, the other edge
 * starts a moment later and springs after it. `left` and `right` are the pill's edges as tab
 * positions; `tabStep` is the distance between two tabs in points, when known, so the back edge
 * settles alike at any width (see `trailSpring`).
 */
export function stretchTo(
  left: SharedValue<number>,
  right: SharedValue<number>,
  index: number,
  tabStep = 0
) {
  'worklet';
  const lead = { duration: LEAD_MS, easing: Easing.out(Easing.cubic) };
  const centre = (left.value + right.value) / 2;
  if (index >= centre) {
    right.value = withTiming(index, lead);
    const spring = trailSpring(Math.abs(index - left.value) * tabStep);
    left.value = withDelay(TRAIL_DELAY_MS, withSpring(index, spring));
  } else {
    left.value = withTiming(index, lead);
    const spring = trailSpring(Math.abs(right.value - index) * tabStep);
    right.value = withDelay(TRAIL_DELAY_MS, withSpring(index, spring));
  }
}

/** How much of tab `index` the pill covers, 0 to 1: drives the label's colour */
export function tabCoverage(left: number, right: number, index: number) {
  'worklet';
  const outside = Math.max(left - index, index - right, 0);
  return 1 - Math.min(1, outside);
}

interface TabBox {
  x: number;
  width: number;
}

export interface SwitcherSlide {
  /** True once every tab has been measured; from then on the indicator paints the selected tab */
  ready: boolean;
  /** The pill's left and right edges, as tab positions */
  left: SharedValue<number>;
  right: SharedValue<number>;
  /** Each tab's place on the track, present once `ready` */
  boxes: TabBox[] | null;
  /** Put the result on tab number `index` as its `onLayout` */
  onTabLayout: (index: number) => (event: LayoutChangeEvent) => void;
}

export interface SwitcherSlideOptions {
  /**
   * For a two-tab toggle whose switch is already driven on the UI thread by a 0 → 1 value (the
   * header Bible / Insight toggle): the pill starts the moment that value starts to move, without
   * waiting for React to re-render with the new selection.
   */
  toggleProgress?: SharedValue<number>;
}

export function useSwitcherSlide(
  selectedIndex: number,
  count: number,
  options?: SwitcherSlideOptions
): SwitcherSlide {
  const [measured, setMeasured] = useState<(TabBox | undefined)[]>([]);
  const left = useSharedValue(selectedIndex);
  const right = useSharedValue(selectedIndex);
  const toggleProgress = options?.toggleProgress;
  const followsProgress = toggleProgress !== undefined;
  // The distance between two tabs in points, once they are measured (0 until then)
  const tabStep = useSharedValue(0);

  // Driven by React state: the usual case
  useEffect(() => {
    if (followsProgress) return;
    stretchTo(left, right, selectedIndex, tabStep.value);
  }, [selectedIndex, followsProgress, left, right, tabStep]);

  // Driven by a UI-thread value: whichever way it starts to move is where the pill goes
  const target = useSharedValue(selectedIndex);
  useAnimatedReaction(
    () => (toggleProgress ? toggleProgress.value : -1),
    (current, previous) => {
      'worklet';
      if (current < 0 || previous === null || previous < 0 || current === previous) return;
      const next = current > previous ? 1 : 0;
      if (next === target.value) return;
      target.value = next;
      stretchTo(left, right, next, tabStep.value);
    },
    [toggleProgress]
  );

  const onTabLayout = useCallback(
    (index: number) => (event: LayoutChangeEvent) => {
      const { x, width } = event.nativeEvent.layout;
      setMeasured((previous) => {
        const old = previous[index];
        if (old && old.x === x && old.width === width) return previous;
        const next = previous.slice();
        next[index] = { x, width };
        return next;
      });
    },
    []
  );

  const boxes = useMemo(() => {
    const list: TabBox[] = [];
    for (let index = 0; index < count; index += 1) {
      const box = measured[index];
      if (!box) return null;
      list.push(box);
    }
    return list.length > 0 ? list : null;
  }, [measured, count]);

  useEffect(() => {
    if (boxes && boxes.length > 1) {
      tabStep.value = (boxes[boxes.length - 1].x - boxes[0].x) / (boxes.length - 1);
    }
  }, [boxes, tabStep]);

  return { ready: boxes !== null, left, right, boxes, onTabLayout };
}

export interface SwitcherIndicatorProps {
  slide: SwitcherSlide;
  /** The selected colour (gold) */
  color: string;
}

/** The moving pill. Put it first inside the track, before the tabs. */
export function SwitcherIndicator({ slide, color }: SwitcherIndicatorProps) {
  // Mounted only once there is something to draw, so its first frame is already in place
  if (!slide.boxes) return null;
  return <IndicatorPill boxes={slide.boxes} left={slide.left} right={slide.right} color={color} />;
}

function IndicatorPill({
  boxes,
  left,
  right,
  color,
}: {
  boxes: TabBox[];
  left: SharedValue<number>;
  right: SharedValue<number>;
  color: string;
}) {
  // The tabs' places as the worklet reads them: a shared value rather than a dependency of the
  // worklet, so the pill follows a new measurement on the UI thread whatever React commits around it
  // (as a dependency, a cold start on a real iPhone once left the header pill undrawn).
  const boxesValue = useSharedValue(boxes);
  useEffect(() => {
    boxesValue.value = boxes;
  }, [boxes, boxesValue]);

  const animatedStyle = useAnimatedStyle(() => {
    const list = boxesValue.value;
    // Where an edge is in points, from its tab position. Past the first or last tab it carries on
    // in a straight line, so the spring's small overshoot shows on the end tabs too.
    const edge = (position: number, rightEdge: boolean) => {
      const at = (index: number) => list[index].x + (rightEdge ? list[index].width : 0);
      const last = list.length - 1;
      if (last === 0) return at(0);
      const from = Math.min(Math.max(Math.floor(position), 0), last - 1);
      return at(from) + (at(from + 1) - at(from)) * (position - from);
    };
    const start = edge(left.value, false);
    const end = edge(right.value, true);
    return {
      width: Math.max(0, end - start),
      transform: [{ translateX: start }],
    };
  });

  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.indicator, { backgroundColor: color }, animatedStyle]}
      testID="switcher-indicator"
    />
  );
}

export interface SwitcherLabelProps extends Omit<TextProps, 'style'> {
  /** The pill's edges: a `useSwitcherSlide` result, or the two shared values of a pill drawn elsewhere */
  slide: Pick<SwitcherSlide, 'left' | 'right'>;
  index: number;
  /** Label colour on the gold pill */
  activeColor: string;
  /** Label colour on the track */
  inactiveColor: string;
  style?: StyleProp<TextStyle>;
  children: ReactNode;
}

/** A tab's label: its colour follows the pill as it passes over, arrives and leaves. */
export function SwitcherLabel({
  slide,
  index,
  activeColor,
  inactiveColor,
  style,
  children,
  ...textProps
}: SwitcherLabelProps) {
  const { left, right } = slide;
  const animatedStyle = useAnimatedStyle(() => {
    const covered = tabCoverage(left.value, right.value, index);
    return { color: interpolateColor(covered, [0, 1], [inactiveColor, activeColor]) };
  }, [index, activeColor, inactiveColor]);

  return (
    <Animated.Text {...textProps} style={[style, animatedStyle]}>
      {children}
    </Animated.Text>
  );
}

const styles = StyleSheet.create({
  // Sits on the track's inset, the same height as a tab; x and width come from the pill's edges
  indicator: {
    position: 'absolute',
    left: 0,
    top: pillSpecs.switcher.inset,
    height: pillSpecs.switcher.tabHeight,
    borderRadius: pillSpecs.radius,
  },
});
