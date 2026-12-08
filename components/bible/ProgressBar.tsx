/**
 * ProgressBar Component
 *
 * Displays reading progress through the current book as a percentage bar.
 *
 * Features:
 * - Light gray track (#e0e0e0)
 * - Gold fill (#b09a6d) with animated width
 * - Percentage text (10px, gold, right-aligned)
 * - Animates fill width on percentage change (200ms ease-in-out)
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
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useReportBottomBarInset } from '@/contexts/BottomBarInsetContext';
import { useTheme } from '@/contexts/ThemeContext';
import { animations, getProgressBarSpecs } from '@/theme/tokens';

interface ProgressBarProps {
  /** Progress percentage (0-100) */
  percentage: number;
  extraBottomInset?: number;
}

export function ProgressBar({ percentage, extraBottomInset = 0 }: ProgressBarProps) {
  const { mode, colors } = useTheme();
  const progressBarSpecs = getProgressBarSpecs(mode);
  const styles = useMemo(
    () => createStyles(progressBarSpecs, colors.background),
    [progressBarSpecs, colors.background]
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

  // The audio dock sits directly on top of this bar; it needs the real height,
  // which comes from the 10px label rather than the 6px track.
  const reportInset = useReportBottomBarInset();
  const ownHeight = useRef(0);
  const handleLayout = useCallback(
    (event: LayoutChangeEvent) => {
      ownHeight.current = event.nativeEvent.layout.height;
      reportInset(ownHeight.current + extraBottomInset);
    },
    [reportInset, extraBottomInset]
  );
  useEffect(() => {
    if (ownHeight.current > 0) reportInset(ownHeight.current + extraBottomInset);
  }, [reportInset, extraBottomInset]);

  return (
    <View style={styles.container} onLayout={handleLayout} testID="progress-bar">
      {/* Track (background) */}
      <View style={styles.track}>
        {/* Fill (animated gold bar) */}
        <Animated.View style={[styles.fill, fillStyle]} testID="progress-bar-fill" />
      </View>

      {/* Percentage text (right-aligned) */}
      <Text style={styles.percentage} testID="progress-bar-percentage">
        {percentage}%
      </Text>
    </View>
  );
}

const createStyles = (
  progressBarSpecs: ReturnType<typeof getProgressBarSpecs>,
  backgroundColor: string
) =>
  StyleSheet.create({
    container: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 8,
      paddingTop: 2,
      backgroundColor: backgroundColor,
    },
    track: {
      flex: 1,
      height: progressBarSpecs.height,
      backgroundColor: progressBarSpecs.backgroundColor,
      overflow: 'hidden',
      borderRadius: progressBarSpecs.height / 2,
    },
    fill: {
      height: '100%',
      backgroundColor: progressBarSpecs.fillColor,
      borderRadius: progressBarSpecs.height / 2,
    },
    percentage: {
      fontSize: progressBarSpecs.percentageFontSize,
      color: progressBarSpecs.percentageColor,
      marginLeft: 8,
      fontWeight: '500',
    },
  });
