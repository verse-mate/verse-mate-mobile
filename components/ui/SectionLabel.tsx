/**
 * SectionLabel
 *
 * The header above a group in a grouped list or a page made of sections (Settings, Help,
 * Downloads, Highlights, Reading Plans): grey, sentence case, 14 semibold. It is written as it
 * should read, never in capitals.
 *
 * A field's own label ("Narration voice") is not a group header: it is the same grey 14 in the
 * regular weight, so a header still reads one step above the fields under it.
 *
 * A section of a reading page (the Study tab, the Jesus pages) is not a group header either: it
 * gets the 20 heading (`typography.heading`).
 */

import { StyleSheet, Text, type TextProps } from 'react-native';
import { useTheme } from '@/contexts/ThemeContext';
import { fontWeights, pageSpecs, typography } from '@/theme/tokens';

export function SectionLabel({ style, ...props }: TextProps) {
  const { colors } = useTheme();
  return (
    <Text
      accessibilityRole="header"
      {...props}
      style={[styles.label, { color: colors.textSecondary }, style]}
    />
  );
}

const styles = StyleSheet.create({
  label: {
    ...typography.label,
    fontWeight: fontWeights.semibold,
    marginBottom: pageSpecs.labelGap,
  },
});
