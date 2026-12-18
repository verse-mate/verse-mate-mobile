/**
 * The header of a reading page that sits under content tabs: a chapter's Summary, By Line, Study
 * and Visuals all start with this, so the title, its icons and the gap to the content are the same
 * on every tab.
 *
 *   Title (24 semibold, wraps)                         [icons, centred on the first line]
 *   Subtitle (14, secondary)                                          Text action (gold)
 *   ── `readingSpecs.headerGap` ──
 *   content
 *
 * The subtitle and the action share one line; either can be left out, and the line with them.
 */

import type React from 'react';
import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Tappable } from '@/components/ui/Tappable';
import { useTheme } from '@/contexts/ThemeContext';
import {
  fontSizes,
  fontWeights,
  type getColors,
  lineHeights,
  readingSpecs,
  spacing,
} from '@/theme/tokens';

export interface ReadingHeaderAction {
  label: string;
  onPress: () => void;
  testID?: string;
}

interface ReadingHeaderProps {
  title: string;
  /** Multiplier from the reader's font-size setting; 1 at the default size */
  scale?: number;
  /** Icon buttons for the title row, each in a `readingSpecs.titleIconBox` box */
  icons?: React.ReactNode;
  subtitle?: string;
  subtitleTestID?: string;
  action?: ReadingHeaderAction;
  /** Extra lines between the title and the subtitle (a scope note, for example) */
  children?: React.ReactNode;
  testID?: string;
  titleTestID?: string;
}

export function ReadingHeader({
  title,
  scale = 1,
  icons,
  subtitle,
  subtitleTestID,
  action,
  children,
  testID,
  titleTestID,
}: ReadingHeaderProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors, scale), [colors, scale]);

  return (
    <View style={styles.container} testID={testID}>
      <View style={styles.titleRow}>
        <Text style={styles.title} accessibilityRole="header" testID={titleTestID}>
          {title}
        </Text>
        {icons ? <View style={styles.icons}>{icons}</View> : null}
      </View>
      {children}
      {subtitle || action ? (
        <View style={styles.metaRow}>
          {subtitle ? (
            <Text style={styles.subtitle} testID={subtitleTestID}>
              {subtitle}
            </Text>
          ) : (
            <View style={styles.fill} />
          )}
          {action ? <ReadingAction {...action} /> : null}
        </View>
      ) : null}
    </View>
  );
}

/**
 * A text action of a reading page ("Expand All"): gold, because it can be tapped. The header shows
 * one beside its subtitle; a page that places it elsewhere uses this so it looks the same.
 */
export function ReadingAction({ label, onPress, testID }: ReadingHeaderAction) {
  const { colors } = useTheme();
  return (
    <Tappable onPress={onPress} accessibilityRole="button" hitSlop={8} testID={testID}>
      <Text style={[actionStyle, { color: colors.goldText }]}>{label}</Text>
    </Tappable>
  );
}

// UI, so it does not follow the reader's font-size setting
const actionStyle = {
  fontSize: fontSizes.bodySmall,
  fontWeight: fontWeights.semibold,
  lineHeight: lineHeights.bodySmall,
} as const;

const createStyles = (colors: ReturnType<typeof getColors>, scale: number) => {
  const titleLine = lineHeights.heading1 * scale;
  const subtitleSize = fontSizes.bodySmall * scale;
  return StyleSheet.create({
    container: {
      marginBottom: readingSpecs.headerGap,
    },
    titleRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: spacing.md,
    },
    title: {
      flex: 1,
      fontSize: fontSizes.heading1 * scale,
      fontWeight: fontWeights.semibold,
      lineHeight: titleLine,
      color: colors.textHeading,
    },
    // Centred on the title's first line, so the icons stay put when a long title wraps
    icons: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      // The last icon, not its tap area, sits on the page margin
      marginRight: -(readingSpecs.titleIconBox - readingSpecs.titleIconSize) / 2,
      marginTop: (titleLine - readingSpecs.titleIconBox) / 2,
    },
    metaRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.md,
      marginTop: readingSpecs.metaGap,
    },
    fill: {
      flex: 1,
    },
    subtitle: {
      flex: 1,
      fontSize: subtitleSize,
      fontWeight: fontWeights.regular,
      lineHeight: lineHeights.bodySmall * scale,
      color: colors.textSecondary,
    },
  });
};
