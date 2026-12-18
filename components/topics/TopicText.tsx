/**
 * TopicText Component
 *
 * Renders structured topic content with proper formatting for:
 * - Topic subtitles (h2 headings)
 * - Reference lists under subtitles
 * - Individual verses with superscript numbers and citations
 * - Pressable verses that trigger tooltips
 *
 * Adapted from web version for React Native.
 */

import * as Haptics from 'expo-haptics';
import { memo, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { HighlightedText, type WordSelection } from '@/components/bible/HighlightedText';
import { ShareButton } from '@/components/bible/ShareButton';
import { useTheme } from '@/contexts/ThemeContext';
import {
  fontSizes,
  fontWeights,
  type getColors,
  interaction,
  lineHeights,
  readingSpecs,
  spacing,
} from '@/theme/tokens';
import type { ParsedTopicContent } from '@/utils/parseTopicMarkdown';
import { parseTopicMarkdown } from '@/utils/parseTopicMarkdown';
import { parseVerseReference } from '@/utils/topics/parseVerseReference';

/**
 * Data passed when a verse is pressed
 */
export interface VersePress {
  bookId: number;
  bookName: string;
  chapterNumber: number;
  verseNumber: number;
  verseText: string;
  verseReference: string;
}

interface TopicTextProps {
  topicName: string;
  markdownContent: string;
  onShare?: () => void;
  onVersePress?: (data: VersePress) => void;
  /** Callback when a word is long-pressed for dictionary lookup */
  onWordSelect?: (selection: WordSelection, clearSelection: () => void) => void;
}

/**
 * Convert a number to Unicode superscript characters
 * Reuses the same logic from topic screen for consistency
 */
function toSuperscript(num: number): string {
  const superscriptMap: Record<string, string> = {
    '0': '⁰',
    '1': '¹',
    '2': '²',
    '3': '³',
    '4': '⁴',
    '5': '⁵',
    '6': '⁶',
    '7': '⁷',
    '8': '⁸',
    '9': '⁹',
  };

  return num
    .toString()
    .split('')
    .map((digit) => superscriptMap[digit] || digit)
    .join('');
}

/**
 * Memoised, and the memo is load-bearing.
 *
 * `TopicPage` re-renders on every `activeView` change — that is what flips Bible <-> Insight — and this
 * subtree is rendered inline in its JSX, so every switch re-rendered the WHOLE references tree: parse
 * output walked again, every verse row and its HighlightedText rebuilt. Measured on an emulator with a
 * release+perf build, six view switches:
 *
 *              janky    p90     p95     p99
 *   Bible      15.8%    28ms    53ms    61ms
 *   Topics     23.9%   150ms   300ms   400ms
 *
 * p50 was the same on both (12-14ms), so this is not a uniformly slow screen — it is a burst of very
 * expensive frames at each switch. Warm switches cost as much as the first, which ruled out one-time
 * mount cost and pointed at re-render instead.
 *
 * Every prop here is stable across a view switch (`onShare`/`onVersePress` are useCallback'd in the screen,
 * `onWordSelect` in TopicPage), so the memo actually bails out rather than just moving the compare cost.
 *
 * HONEST OUTCOME: this did NOT move the frame numbers (p90 150ms -> 133ms, p95 300ms -> 300ms, jank
 * 23.9% -> 25.4% — all inside this harness's documented run-to-run noise). An atrace then showed the switch
 * is not bound by React at all: 232.93ms of the worst 288ms frame was `Record View#draw()`, with
 * `traversal` at 0.76ms. The change is kept because avoiding a full re-render of this subtree on every
 * view switch is correct on its own terms, but it is NOT the fix for the switch cost, and recording it as
 * one would misdirect whoever picks this up next.
 */
export const TopicText = memo(function TopicText({
  topicName,
  markdownContent,
  onShare,
  onVersePress,
  onWordSelect,
}: TopicTextProps) {
  const { colors } = useTheme();
  // useMemo, not a bare call: createStyles builds a whole StyleSheet, and TopicPage already memoises the
  // identical call. This one rebuilt it on every render.
  const styles = useMemo(() => createStyles(colors), [colors]);

  // Parse the markdown content into structured data
  const parsedContent: ParsedTopicContent = useMemo(() => {
    return parseTopicMarkdown(markdownContent);
  }, [markdownContent]);

  // Helper function to handle verse press
  const handleVersePress = (verseText: string, reference: string, verseNumberOverride?: string) => {
    if (!onVersePress) return;

    // Parse the reference to extract components
    const parsed = parseVerseReference(reference);
    if (!parsed) {
      console.warn(`Failed to parse verse reference: ${reference}`);
      return;
    }

    // If we have an explicit verse number from the text content (e.g. clicking on Verse 5 in a 1-5 block),
    // use that instead of what the reference string says (which might be "1-5" -> 1).
    if (verseNumberOverride) {
      const overrideNum = Number.parseInt(verseNumberOverride, 10);
      if (!Number.isNaN(overrideNum)) {
        parsed.verseNumber = overrideNum;
      }
    }

    // Trigger haptic feedback
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    // Call the callback with parsed data
    onVersePress({
      bookId: parsed.bookId,
      bookName: parsed.bookName,
      chapterNumber: parsed.chapterNumber,
      verseNumber: parsed.verseNumber,
      verseText: verseText.trim(),
      verseReference: reference,
    });
  };

  // Helper function to render reference list with proper styling
  const renderReferenceList = (referenceList: string) => {
    if (!referenceList) return null;

    // Remove outer parentheses if present
    const cleanList = referenceList.replace(/^\(|\)$/g, '');
    // Split by comma but keep each reference together
    const refs = cleanList.split(',').map((ref) => ref.trim());

    return <Text style={styles.subtitleReference}>({refs.join(', ')})</Text>;
  };

  return (
    <View style={styles.contentBox}>
      {/* Topic title with share button */}
      <View style={styles.titleContainer}>
        <Text style={styles.title}>{topicName}</Text>
        {onShare && (
          <View style={styles.iconButtons}>
            <ShareButton onShare={onShare} />
          </View>
        )}
      </View>

      {/* Render each subtitle section */}
      {parsedContent.subtitles.map((section, index) => (
        <View key={`${section.subtitle}-${index}`} style={styles.textBox}>
          {/* Subtitle */}
          <View style={styles.subtitleBox}>
            <Text style={styles.subtitle}>{section.subtitle}</Text>
            {/* Reference list under subtitle (grayed out) */}
            {section.referenceList && renderReferenceList(section.referenceList)}
          </View>

          {/* Verses container */}
          <View style={styles.versesContainer}>
            <Text style={styles.versesText}>
              {section.verses.map((verse, verseIndex) => {
                // Only make verse pressable if it has a reference (display or clickable) and onVersePress callback
                const isPressable = Boolean(
                  (verse.reference || verse.clickableReference) && onVersePress
                );

                const parsedVerseNumber = Number.parseInt(verse.verseNumber ?? '', 10) || 0;

                return (
                  <Text key={`${verse.verseNumber}-${verse.reference}-${verseIndex}`}>
                    {/* Verse number as superscript - only show if verse number exists */}
                    {verse.verseNumber && (
                      <Text style={styles.verseNumber}>
                        {toSuperscript(Number.parseInt(verse.verseNumber, 10))}
                      </Text>
                    )}
                    {/* Verse text — HighlightedText adds word long-press for dictionary lookup */}
                    <HighlightedText
                      perfSurface="topics.verse"
                      text={verse.text}
                      verseNumber={parsedVerseNumber}
                      style={[styles.verseText, isPressable && styles.verseTextPressable]}
                      onVerseTap={
                        isPressable
                          ? () =>
                              handleVersePress(
                                verse.text,
                                verse.reference || verse.clickableReference || '',
                                verse.verseNumber
                              )
                          : undefined
                      }
                      onWordSelect={onWordSelect}
                      isVisible={true}
                    />
                    {/* Reference citation (grayed out) - only show if reference exists (DISPLAY ONLY) */}
                    {verse.reference && (
                      <Text style={styles.verseReference}> ({verse.reference})</Text>
                    )}
                    {/* Add space between verses */}
                    {verseIndex < section.verses.length - 1 && ' '}
                  </Text>
                );
              })}
            </Text>
          </View>
        </View>
      ))}
    </View>
  );
});

const createStyles = (colors: ReturnType<typeof getColors>) =>
  StyleSheet.create({
    contentBox: {
      flexDirection: 'column',
      // The reading rhythm: one section gap between the title and each section, as on a chapter
      gap: readingSpecs.sectionGap,
      paddingBottom: spacing.xxxl,
    },
    titleContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.md,
    },
    title: {
      flex: 1,
      fontFamily: 'System',
      fontWeight: fontWeights.semibold,
      fontSize: fontSizes.displayMedium,
      lineHeight: lineHeights.displayMedium,
      color: colors.textHeading,
      marginRight: spacing.md,
    },
    iconButtons: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    textBox: {
      flexDirection: 'column',
      gap: spacing.md,
    },
    subtitleBox: {
      flexDirection: 'column',
      gap: 4,
      width: '100%',
    },
    subtitle: {
      fontFamily: 'System',
      fontSize: fontSizes.heading2,
      fontWeight: fontWeights.semibold,
      lineHeight: lineHeights.heading2,
      textAlign: 'left',
      color: colors.textHeading,
    },
    subtitleReference: {
      fontFamily: 'System',
      fontSize: fontSizes.body,
      fontWeight: fontWeights.regular,
      lineHeight: lineHeights.body,
      textAlign: 'left',
      color: colors.textTertiary,
    },
    versesContainer: {
      width: '100%',
    },
    versesText: {
      fontSize: fontSizes.bodyLarge,
      lineHeight: fontSizes.bodyLarge * lineHeights.scripture,
      textAlign: 'left',
      color: colors.textBody,
    },
    verseNumber: {
      fontSize: fontSizes.bodyLarge,
      fontWeight: fontWeights.semibold,
      // Grey, not gold: on a topic page the number cannot be tapped (the verse text is the tap
      // target, where there is one), and gold on a verse number means "tap me" on the Bible page
      color: colors.textTertiary,
      marginRight: spacing.xs / 2,
    },
    verseText: {
      fontFamily: 'System',
      fontWeight: fontWeights.regular,
      fontSize: fontSizes.bodyLarge,
      lineHeight: fontSizes.bodyLarge * lineHeights.scripture,
      color: colors.textBody,
    },
    verseTextPressable: {
      // Subtle indicator that verse is interactive (optional, can be removed if too subtle)
    },
    versePressable: {
      // Wrapper for pressable verse - inline display
    },
    versePressablePressed: {
      opacity: interaction.pressedOpacity,
    },
    verseReference: {
      fontFamily: 'System',
      fontWeight: fontWeights.regular,
      fontSize: fontSizes.body,
      lineHeight: lineHeights.body,
      color: colors.textTertiary,
    },
  });
