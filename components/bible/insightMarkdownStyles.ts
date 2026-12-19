/**
 * The Insight markdown styles — Summary, By-Line and Detailed commentary.
 *
 * Lifted out of ChapterReader so the Jesus feature renders commentary with the
 * SAME styles rather than an approximation of them. The approximation is what
 * Andy reported twice: By-Line in grey at a fixed small size ("colors aren't
 * consistent w the other pages … make all Jesus same as others") while the
 * reader's By-Line is primary-coloured and follows the font-size setting.
 * One definition, two readers.
 */
import { StyleSheet } from 'react-native';
import {
  fontSizes,
  fontWeights,
  type getColors,
  lineHeights,
  radii,
  readingSpecs,
  spacing,
} from '@/theme/tokens';

export const createInsightMarkdownStyles = (
  colors: ReturnType<typeof getColors>,
  userFontSize: number = fontSizes.bodyLarge,
  /** The page's side margin, so a rule can run past it to the edges */
  sideMargin: number = spacing.lg
) => {
  // Scale Insight (Summary / By Line / Detailed) markdown with the reader's
  // font-size preference, mirroring the verse-text scaling above. Previously
  // these were fixed tokens, so the slider moved verse text but not the
  // Insight — the bug Andy reported. bodyLarge (18) is the default reader
  // size, so the scale is 1 at the default.
  const contentScale = userFontSize / fontSizes.bodyLarge;
  const bodyFont = fontSizes.bodyLarge * contentScale;
  const heading1Font = fontSizes.heading1 * contentScale;
  const heading2Font = fontSizes.heading2 * contentScale;
  const heading3Font = fontSizes.bodyLarge * contentScale;
  return StyleSheet.create({
    body: {
      fontSize: bodyFont,
      lineHeight: bodyFont * lineHeights.reading,
      color: colors.textBody,
    },
    heading1: {
      fontSize: heading1Font,
      fontWeight: fontWeights.semibold,
      lineHeight: heading1Font * lineHeights.readingHeading,
      color: colors.textHeading,
      marginTop: readingSpecs.sectionGap,
      marginBottom: readingSpecs.headingGap,
    },
    heading2: {
      fontSize: heading2Font,
      fontWeight: fontWeights.semibold,
      lineHeight: heading2Font * lineHeights.readingHeading,
      color: colors.textHeading,
      marginTop: readingSpecs.sectionGap,
      marginBottom: readingSpecs.headingGap,
    },
    heading3: {
      fontSize: heading3Font,
      fontWeight: fontWeights.semibold,
      lineHeight: heading3Font * lineHeights.readingHeading,
      color: colors.textHeading,
      marginTop: readingSpecs.subheadingGap,
      marginBottom: readingSpecs.headingGap,
    },
    paragraph: {
      fontSize: bodyFont,
      lineHeight: bodyFont * lineHeights.reading,
      color: colors.textBody,
      marginBottom: readingSpecs.paragraphGap,
    },
    strong: {
      fontWeight: fontWeights.semibold,
      color: colors.textHeading,
    },
    em: {
      fontStyle: 'italic',
      color: colors.textBody,
    },
    list_item: {
      fontSize: bodyFont,
      lineHeight: bodyFont * lineHeights.reading,
      color: colors.textBody,
      marginBottom: spacing.sm,
    },
    bullet_list: {
      marginBottom: spacing.lg,
    },
    ordered_list: {
      marginBottom: spacing.lg,
    },
    code_inline: {
      fontFamily: 'monospace',
      fontSize: fontSizes.bodySmall,
      backgroundColor: colors.card,
      paddingHorizontal: spacing.xs,
      paddingVertical: 2,
      borderRadius: radii.sm,
      color: colors.textPrimary,
    },
    fence: {
      fontFamily: 'monospace',
      fontSize: fontSizes.bodySmall,
      backgroundColor: colors.card,
      padding: spacing.md,
      borderRadius: radii.lg,
      marginBottom: spacing.lg,
      color: colors.textPrimary,
    },
    blockquote: {
      // Drawn by QuoteBlock (gold rule sized to the text); only the spacing is set here
      marginBottom: spacing.lg,
    },
    link: {
      color: colors.goldText,
      textDecorationLine: 'underline',
    },
    hr: {
      backgroundColor: colors.borderSecondary,
      height: StyleSheet.hairlineWidth,
      marginVertical: spacing.xl,
      // Divider rule: hairlines run edge to edge, past the page margin the text keeps
      marginHorizontal: -sideMargin,
    },
  });
};
