/**
 * QuoteBlock
 *
 * The one look for a quote anywhere in the app: the quoted text, indented, with a thin gold rule
 * down its left edge. The rule hugs the letters (see `quoteRuleInsets`): it runs from the capitals
 * of the first line to the baseline of the last, not the full height of the box.
 */

import type { ReactNode } from 'react';
import { type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';
import { useTheme } from '@/contexts/ThemeContext';
import { quoteRuleInsets } from '@/lib/text/quote-rule';
import { shapeSpecs } from '@/theme/tokens';

interface QuoteBlockProps {
  children: ReactNode;
  /** Font size and line height of the quoted text: the rule is sized from them */
  fontSize: number;
  lineHeight: number;
  /** Empty space above the first line and under the last (for example a paragraph's margins) */
  leadingSpace?: number;
  trailingSpace?: number;
  /** Spacing around the quote */
  style?: StyleProp<ViewStyle>;
  /** Colour of the rule; gold (Scripture) unless given */
  ruleColor?: string;
  testID?: string;
}

export function QuoteBlock({
  children,
  fontSize,
  lineHeight,
  leadingSpace = 0,
  trailingSpace = 0,
  style,
  ruleColor,
  testID,
}: QuoteBlockProps) {
  const { colors } = useTheme();
  const insets = quoteRuleInsets(fontSize, lineHeight);
  return (
    <View style={[styles.quote, style]} testID={testID}>
      <View
        style={[
          styles.rule,
          {
            backgroundColor: ruleColor ?? colors.gold,
            top: insets.top + leadingSpace,
            bottom: insets.bottom + trailingSpace,
          },
        ]}
      />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  quote: {
    paddingLeft: shapeSpecs.quoteIndent,
  },
  rule: {
    position: 'absolute',
    left: 0,
    width: shapeSpecs.quoteRuleWidth,
    borderRadius: shapeSpecs.quoteRuleWidth / 2,
  },
});
