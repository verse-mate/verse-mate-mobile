/**
 * ReadingProgressBar Component
 *
 * Reusable reading progress bar for split view layouts.
 * Shows a horizontal progress bar with percentage indicator.
 *
 * Used by both Bible reading and Topics screens in split view mode.
 *
 * @see Spec: agent-os/specs/landscape-tablet-optimization/plan.md
 */

import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/contexts/ThemeContext';
import {
  fontWeights,
  getProgressBarSpecs,
  getSplitViewSpecs,
  pageSpecs,
  radii,
  spacing,
} from '@/theme/tokens';

/**
 * Props for ReadingProgressBar
 */
export interface ReadingProgressBarProps {
  /** Current reading progress (0-100) */
  progress: number;
  /** The panel's side margin, so the bar lines up with the text above it. Default: the phone's */
  sidePadding?: number;

  /** Whether to show the progress bar */
  visible?: boolean;

  /** Test ID for testing */
  testID?: string;
}

/**
 * ReadingProgressBar Component
 *
 * Renders a horizontal progress bar with percentage display.
 * Designed to sit at the bottom of the content panel in split view.
 */
export function ReadingProgressBar({
  progress,
  visible = true,
  testID = 'reading-progress-bar',
  sidePadding = pageSpecs.sidePadding,
}: ReadingProgressBarProps) {
  const { mode, colors } = useTheme();
  const specs = useMemo(() => getSplitViewSpecs(mode), [mode]);
  const barSpecs = useMemo(() => getProgressBarSpecs(mode), [mode]);
  const styles = createStyles(specs, barSpecs, colors, sidePadding);

  // Clamp progress between 0 and 100
  const clampedProgress = Math.max(0, Math.min(100, progress));

  if (!visible) {
    return null;
  }

  return (
    <View style={styles.container} testID={testID}>
      {/* Progress Bar Track */}
      <View style={styles.barContainer}>
        {/* Background Track */}
        <View style={styles.track} />

        {/* Progress Fill */}
        <View style={[styles.fill, { width: `${clampedProgress}%` }]} />
      </View>

      {/* Percentage Label */}
      <Text style={styles.percentageText}>{Math.round(clampedProgress)}%</Text>
    </View>
  );
}

/**
 * Create styles for ReadingProgressBar
 */
function createStyles(
  specs: ReturnType<typeof getSplitViewSpecs>,
  barSpecs: ReturnType<typeof getProgressBarSpecs>,
  colors: ReturnType<typeof useTheme>['colors'],
  sidePadding: number
) {
  return StyleSheet.create({
    container: {
      height: specs.progressBarHeight,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: sidePadding,
      backgroundColor: colors.background,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.borderSecondary,
      gap: spacing.md,
    },
    barContainer: {
      flex: 1,
      // The same thin bar as the reader's in portrait
      height: barSpecs.readerHeight,
      borderRadius: radii.full,
      overflow: 'hidden',
      position: 'relative',
    },
    track: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: specs.progressBarTrackColor,
      borderRadius: radii.full,
    },
    fill: {
      position: 'absolute',
      top: 0,
      left: 0,
      bottom: 0,
      backgroundColor: specs.progressBarFillColor,
      borderRadius: radii.full,
    },
    percentageText: {
      fontSize: barSpecs.percentageFontSize,
      fontWeight: fontWeights.semibold,
      color: barSpecs.percentageColor,
      minWidth: 32,
      textAlign: 'right',
    },
  });
}

export default ReadingProgressBar;
