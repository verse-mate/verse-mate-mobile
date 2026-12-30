/**
 * ProgressBar Component
 *
 * Displays reading progress through the current book as a percentage bar.
 *
 * Features:
 * - Light gray track (#e0e0e0)
 * - Animates fill width on percentage change (200ms ease-in-out)
 * - Comes and goes with the previous / next chapter buttons (`visible`): it tells you where the
 *   chapter sits in the book and they take you to the next one, so they belong together. It slides
 *   up into place and fades in, and slides back down and fades out.
 * - It lies over the bottom of the page instead of taking a strip of its own, and its background
 *   fades away with it, so when it is hidden the text runs to the bottom of the screen and nothing
 *   above it moves. Only while the audio player is docked on top of it does the background stay,
 *   so no sliver of text shows between the player and the screen edge.
 *
 * @see Spec lines 283-294, 1480-1504 (ProgressBar specs)
 * @see Task Group 8.3
 *
 * @example
 * <ProgressBar percentage={42} />
 * // Renders: 42% progress bar at bottom of screen
 */

import { useCallback, useEffect, useMemo, useRef } from 'react';
import { type LayoutChangeEvent, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useOptionalAudioPlayer } from '@/contexts/AudioPlayerContext';
import { useReportBottomBarInset } from '@/contexts/BottomBarInsetContext';
import { useTheme } from '@/contexts/ThemeContext';
import { animationDurations, animations, fontWeights, getProgressBarSpecs } from '@/theme/tokens';

interface ProgressBarProps {
  /** Progress percentage (0-100) */
  percentage: number;
  extraBottomInset?: number;
  /** Shown or hidden, together with the previous / next chapter buttons. Default: shown. */
  visible?: boolean;
}

/** How far the bar travels as it slides in and out: about its own height */
const SLIDE_DISTANCE = 16;

export function ProgressBar({
  percentage,
  extraBottomInset = 0,
  visible = true,
}: ProgressBarProps) {
  const { mode, colors } = useTheme();
  const progressBarSpecs = getProgressBarSpecs(mode);
  const insets = useSafeAreaInsets();
  // At the very bottom of a phone with rounded corners the bar keeps a small gap under it; the wide
  // side inset is what keeps the corners from clipping it. With the plan bar under it, or on a
  // phone with square corners, it needs no gap.
  const atScreenBottom = extraBottomInset === 0 && insets.bottom > 0;
  // With the audio player docked on top, this strip is the bottom of the player: it takes the
  // player's fill so the player reads as one block down to the edge of the screen.
  const player = useOptionalAudioPlayer();
  const dockOnTop = !!player?.currentTrack && player.dockVisible;
  const stripColor = dockOnTop ? colors.backgroundElevated : colors.background;
  const styles = useMemo(
    () => createStyles(progressBarSpecs, stripColor, atScreenBottom),
    [progressBarSpecs, stripColor, atScreenBottom]
  );

  // Shared value for animated width
  const fillWidth = useSharedValue(percentage);

  // Animate fill width when percentage changes
  useEffect(() => {
    fillWidth.value = withTiming(percentage, {
      duration: animations.progressBar.duration, // 200ms
    });
  }, [percentage, fillWidth]);

  // Animated style for fill bar
  const fillStyle = useAnimatedStyle(() => ({
    width: `${fillWidth.value}%`,
  }));

  // Slides up and fades in, slides down and fades out, in step with the chapter buttons' fade
  const shown = useSharedValue(visible ? 1 : 0);
  useEffect(() => {
    shown.value = withTiming(visible ? 1 : 0, {
      duration: animationDurations.normal,
      easing: visible ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
    });
  }, [visible, shown]);
  const slideStyle = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ translateY: (1 - shown.value) * SLIDE_DISTANCE }],
  }));
  // The background goes with the bar, unless the audio player is docked on top of it
  const backgroundStyle = useAnimatedStyle(() => ({
    opacity: dockOnTop ? 1 : shown.value,
  }));

  // The audio dock sits directly on top of this bar; it needs the real height,
  // which comes from the 10px label rather than the 6px track.
  const reportInset = useReportBottomBarInset();
  const ownHeight = useRef(0);
  const handleLayout = useCallback(
    (event: LayoutChangeEvent) => {
      ownHeight.current = event.nativeEvent.layout.height;
      reportInset(ownHeight.current + extraBottomInset, ownHeight.current);
    },
    [reportInset, extraBottomInset]
  );
  useEffect(() => {
    if (ownHeight.current > 0) reportInset(ownHeight.current + extraBottomInset, ownHeight.current);
  }, [reportInset, extraBottomInset]);

  return (
    <View
      style={[styles.container, { bottom: extraBottomInset }]}
      onLayout={handleLayout}
      pointerEvents="none"
      testID="progress-bar"
    >
      <Animated.View style={[styles.background, backgroundStyle]} />
      <Animated.View style={[styles.row, slideStyle]}>
        {/* Track (background) */}
        <View style={styles.track}>
          {/* Fill (animated gold bar) */}
          <Animated.View style={[styles.fill, fillStyle]} testID="progress-bar-fill" />
        </View>

        {/* Percentage text (right-aligned) */}
        <Text style={styles.percentage} testID="progress-bar-percentage">
          {percentage}%
        </Text>
      </Animated.View>
    </View>
  );
}

const createStyles = (
  progressBarSpecs: ReturnType<typeof getProgressBarSpecs>,
  backgroundColor: string,
  atScreenBottom: boolean
) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    // Lies over the bottom of the page (above the plan bar when there is one)
    container: {
      position: 'absolute',
      left: 0,
      right: 0,
      paddingHorizontal: progressBarSpecs.readerSidePadding,
      paddingTop: 2,
      paddingBottom: atScreenBottom ? progressBarSpecs.readerBottomGap : 0,
    },
    background: {
      ...StyleSheet.absoluteFill,
      backgroundColor: backgroundColor,
    },
    track: {
      flex: 1,
      height: progressBarSpecs.readerHeight,
      backgroundColor: progressBarSpecs.backgroundColor,
      overflow: 'hidden',
      borderRadius: progressBarSpecs.readerHeight / 2,
    },
    fill: {
      height: '100%',
      backgroundColor: progressBarSpecs.fillColor,
      borderRadius: progressBarSpecs.readerHeight / 2,
    },
    percentage: {
      fontSize: progressBarSpecs.percentageFontSize,
      color: progressBarSpecs.percentageColor,
      marginLeft: 8,
      fontWeight: fontWeights.semibold,
    },
  });
