/**
 * Text styles for the Analysis box in the verse drawers (Verse Insight, auto-highlight, topic verse).
 *
 * One place for all three, and the same type rules as the rest of the drawer:
 * - one size, 16 (body), so a heading inside the box doesn't add another size
 * - two weights: regular and semibold
 * - quotes look like the verse quote above the box: a thin gold bar, no box of their own
 *
 * The reader's Insight tab has its own, larger styles in components/bible/insightMarkdownStyles.ts.
 */
import { StyleSheet } from 'react-native';
import { fontSizes, fontWeights, type getColors, lineHeights, spacing } from '@/theme/tokens';

export const createDrawerMarkdownStyles = (colors: ReturnType<typeof getColors>) => {
  const heading = {
    fontSize: fontSizes.body,
    lineHeight: lineHeights.body,
    fontWeight: fontWeights.semibold,
    color: colors.textPrimary,
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
  };
  return StyleSheet.create({
    body: {
      fontSize: fontSizes.body,
      lineHeight: lineHeights.body,
      color: colors.textPrimary,
    },
    heading1: heading,
    heading2: heading,
    heading3: heading,
    paragraph: {
      fontSize: fontSizes.body,
      lineHeight: lineHeights.body,
      color: colors.textPrimary,
      marginTop: 0,
      marginBottom: spacing.sm,
    },
    strong: {
      fontWeight: fontWeights.semibold,
      color: colors.textPrimary,
    },
    em: {
      fontStyle: 'italic',
      color: colors.textPrimary,
    },
    blockquote: {
      // Drawn by QuoteBlock (gold rule sized to the text); only the spacing is set here
      marginBottom: spacing.sm,
    },
  });
};
