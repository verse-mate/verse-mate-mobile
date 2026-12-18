/**
 * SectionLabel
 *
 * The one label above a section, everywhere in the app: small capitals (`typography.eyebrow`).
 *
 * - `section` (default): gold. It names a section of a page: Settings, Help, Downloads, the Study
 *   tab, the Jesus pages. One of gold's four jobs.
 * - `quiet`: the same label in grey. Inside a drawer, where the drawer's own title is already
 *   gold, and for details that are not section names (a count, a card's reference).
 *
 * A field's own label ("First Name") is not a section label: it stays sentence case, grey, 14.
 */

import { StyleSheet, Text, type TextProps } from 'react-native';
import { useTheme } from '@/contexts/ThemeContext';
import { pageSpecs, typography } from '@/theme/tokens';

interface SectionLabelProps extends TextProps {
  tone?: 'section' | 'quiet';
}

export function SectionLabel({ style, tone = 'section', ...props }: SectionLabelProps) {
  const { colors } = useTheme();
  return (
    <Text
      accessibilityRole="header"
      {...props}
      style={[
        styles.label,
        { color: tone === 'quiet' ? colors.textSecondary : colors.goldText },
        style,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  label: {
    ...typography.eyebrow,
    marginBottom: pageSpecs.labelGap,
  },
});
