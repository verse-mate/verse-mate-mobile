/**
 * VerseQuote
 *
 * A quoted verse inside a drawer: app body text in the secondary colour, in a `QuoteBlock`.
 */

import { type StyleProp, StyleSheet, Text, type ViewStyle } from 'react-native';
import { QuoteBlock } from '@/components/ui/QuoteBlock';
import { useTheme } from '@/contexts/ThemeContext';
import { fontSizes, lineHeights } from '@/theme/tokens';

interface VerseQuoteProps {
  children: string;
  numberOfLines?: number;
  /** Spacing around the quote */
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function VerseQuote({ children, numberOfLines, style, testID }: VerseQuoteProps) {
  const { colors } = useTheme();
  return (
    <QuoteBlock fontSize={fontSizes.body} lineHeight={lineHeights.body} style={style}>
      <Text
        style={[styles.text, { color: colors.textSecondary }]}
        numberOfLines={numberOfLines}
        testID={testID}
      >
        {children}
      </Text>
    </QuoteBlock>
  );
}

const styles = StyleSheet.create({
  text: {
    fontSize: fontSizes.body,
    lineHeight: lineHeights.body,
  },
});
