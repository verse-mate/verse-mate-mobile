/**
 * TopicContentPanel Component
 *
 * Left panel for split view that displays Bible references content.
 * Includes header with topic name and progress bar at bottom.
 *
 * Features:
 * - Dark header bar with topic dropdown
 * - Scrollable Bible references content
 * - Progress bar showing reading position
 * - Floating navigation buttons for prev/next topic
 *
 * @see Spec: agent-os/specs/landscape-tablet-optimization/plan.md
 */

import { useCallback, useMemo, useRef, useState } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent, ScrollViewInstance } from 'react-native';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BottomLogo } from '@/components/bible/BottomLogo';
import { FloatingActionButtons } from '@/components/bible/FloatingActionButtons';
import type { WordSelection } from '@/components/bible/HighlightedText';
import { TopicText, type VersePress } from '@/components/topics/TopicText';
import { Icon } from '@/components/ui/Icon';
import { ReadingProgressBar } from '@/components/ui/ReadingProgressBar';
import { Tappable } from '@/components/ui/Tappable';
import { useTheme } from '@/contexts/ThemeContext';
import { usePageMargin } from '@/hooks/use-page-margin';
import { Markdown } from '@/lib/markdown/Markdown';
import { useTopicReferences } from '@/src/api';
import {
  fontSizes,
  fontWeights,
  type getColors,
  getHeaderSpecs,
  iconSpecs,
  lineHeights,
  pageSpecs,
  readingSpecs,
  spacing,
  typography,
} from '@/theme/tokens';

/**
 * Convert a number to Unicode superscript characters
 */
function toSuperscript(num: number): string {
  const superscriptMap: Record<string, string> = {
    '0': '\u2070',
    '1': '\u00b9',
    '2': '\u00b2',
    '3': '\u00b3',
    '4': '\u2074',
    '5': '\u2075',
    '6': '\u2076',
    '7': '\u2077',
    '8': '\u2078',
    '9': '\u2079',
  };

  return num
    .toString()
    .split('')
    .map((digit) => superscriptMap[digit] || digit)
    .join('');
}

/**
 * Format verse numbers as superscripts
 */
function formatVerseNumbers(text: string): string {
  if (!text) return text;
  const versePattern = /^(\d+)\n([^\n])/gm;
  return text.replace(versePattern, (_match, verseNum, firstChar) => {
    return `**${toSuperscript(Number.parseInt(verseNum, 10))}**${firstChar}`;
  });
}

/**
 * Props for TopicContentPanel
 */
export interface TopicContentPanelProps {
  /** Topic UUID */
  topicId: string;

  /** Topic name for display in header */
  topicName: string;

  /** Topic description (optional) */
  topicDescription?: string | null;

  /** Callback when header dropdown is pressed (for navigation modal) */
  onHeaderPress?: () => void;

  /** Callback when share button is pressed */
  onShare?: () => void;

  /** Callback for navigating to previous topic */
  onNavigatePrev?: () => void;

  /** Callback for navigating to next topic */
  onNavigateNext?: () => void;

  /** Whether there is a previous topic */
  hasPrevTopic?: boolean;

  /** Whether there is a next topic */
  hasNextTopic?: boolean;

  /** Callback for scroll events (velocity tracking) */
  onScroll?: (velocity: number, isAtBottom: boolean) => void;

  /** Callback for tap events (toggle visibility) */
  onTap?: () => void;

  /** Callback when a verse is pressed */
  onVersePress?: (verseData: VersePress) => void;

  /**
   * Ask the SCREEN to show a word definition.
   *
   * Not rendered here: this panel sits inside a `PagerView` page, and on iOS an RN <Modal> presented from
   * there is rejected by UIKit — "Presenting view controller <RCTFabricModalHostViewController> from
   * detached view controller" — and never appears. Mirrors `onVersePress` above.
   */
  onWordDefine?: (word: string, verseNumber: number) => void;

  /** Whether floating controls should be visible */
  visible?: boolean;

  /** Test ID for testing */
  testID?: string;
}

/**
 * TopicContentPanel Component
 *
 * Displays Bible references content in the left panel of split view.
 */
export function TopicContentPanel({
  topicId,
  topicName,
  topicDescription,
  onHeaderPress,
  onShare,
  onNavigatePrev,
  onNavigateNext,
  hasPrevTopic = false,
  hasNextTopic = false,
  onScroll,
  onTap,
  onVersePress,
  onWordDefine,
  visible = true,
  testID = 'topic-content-panel',
}: TopicContentPanelProps) {
  const { mode, colors } = useTheme();
  const headerSpecs = useMemo(() => getHeaderSpecs(mode), [mode]);
  const insets = useSafeAreaInsets();
  const pageMargin = usePageMargin();
  // useMemo: createStyles builds two StyleSheet objects, and this panel re-renders on every view/tab
  // switch. Rebuilding them per render is pure waste on a measured-hot path.
  const { styles, markdownStyles } = useMemo(
    () => createStyles(headerSpecs, colors, insets, pageMargin),
    [headerSpecs, colors, insets, pageMargin]
  );

  // Reading progress state
  const [progress, setProgress] = useState(0);
  const scrollViewRef = useRef<ScrollViewInstance>(null);

  // Velocity tracking
  const lastScrollY = useRef(0);
  const lastScrollTime = useRef(0);

  // Word definitions are OWNED BY THE SCREEN — see `onWordDefine` on the props type.
  const handleWordSelect = useCallback(
    (selection: WordSelection, clearSelection: () => void) => {
      onWordDefine?.(selection.word, selection.verseNumber);
      clearSelection();
    },
    [onWordDefine]
  );

  // Fetch references for this topic
  const { data: references } = useTopicReferences(topicId);

  // Handle scroll to calculate reading progress and velocity
  const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;

    // Calculate progress
    const scrollableHeight = contentSize.height - layoutMeasurement.height;
    if (scrollableHeight > 0) {
      const scrollProgress = Math.min(100, Math.max(0, (contentOffset.y / scrollableHeight) * 100));
      setProgress(Math.round(scrollProgress));
    }

    // Calculate velocity for FAB visibility
    if (onScroll) {
      const currentY = contentOffset.y;
      const currentTime = Date.now();
      const dt = currentTime - lastScrollTime.current;

      // Calculate velocity (px/ms) if sufficient time has passed (e.g. 16ms frame)
      if (dt > 10) {
        const dy = currentY - lastScrollY.current;
        // Calculate velocity (px/s) - multiply by 1000
        // Positive = scrolling down, Negative = scrolling up
        const velocity = (dy / dt) * 1000;

        // Check if at bottom
        const isAtBottom = currentY + layoutMeasurement.height >= contentSize.height - 20;

        onScroll(velocity, isAtBottom);

        lastScrollY.current = currentY;
        lastScrollTime.current = currentTime;
      }
    }
  };

  // Check if we have content
  const hasContent =
    references &&
    typeof references === 'object' &&
    'content' in references &&
    typeof references.content === 'string';

  const contentString = hasContent ? (references.content as string) : '';
  const hasStructuredContent = hasContent && contentString.includes('## ');

  return (
    <View style={styles.container} testID={testID}>
      {/* Header Bar */}
      <Tappable style={styles.header} onPress={onHeaderPress} testID={`${testID}-header`}>
        <View style={styles.headerContent}>
          <Text
            style={styles.headerTitle}
            numberOfLines={1}
            maxFontSizeMultiplier={headerSpecs.maxFontScale}
          >
            {topicName}
          </Text>
          <Icon
            name="chevron-down"
            size={iconSpecs.titleChevronSize}
            color={headerSpecs.iconColor}
          />
        </View>
      </Tappable>

      {/* Content Area */}
      <ScrollView
        ref={scrollViewRef}
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={true}
        onScroll={handleScroll}
        scrollEventThrottle={16}
        testID={`${testID}-scroll`}
        // Simple tap detection
        onTouchEnd={() => {
          // We can't distinguish drag vs tap easily here without heuristic.
        }}
      >
        {/* Helper for tap detection on content */}
        <Pressable
          onPress={() => onTap?.()}
          style={{ flex: 1 }}
          // Ensure it doesn't block scrolling/selection
          delayLongPress={500}
        >
          {hasContent ? (
            hasStructuredContent ? (
              <TopicText
                topicName={topicName}
                markdownContent={contentString}
                onShare={onShare}
                onVersePress={onVersePress}
                onWordSelect={handleWordSelect}
              />
            ) : (
              <>
                {/* Topic Title */}
                <View style={styles.titleRow}>
                  <Text style={styles.topicTitle} accessibilityRole="header">
                    {topicName}
                  </Text>
                </View>

                {/* Topic Description */}
                {topicDescription && (
                  <Text style={styles.topicDescription}>{topicDescription}</Text>
                )}

                {/* References Content */}
                <View style={styles.referencesContainer}>
                  <Markdown style={markdownStyles}>
                    {formatVerseNumbers(contentString)
                      .replace(/\n\n/g, '___PARAGRAPH___')
                      .replace(/\n/g, ' ')
                      .replace(/___PARAGRAPH___/g, '\n\n')}
                  </Markdown>
                </View>
              </>
            )
          ) : (
            <>
              {/* Topic Title */}
              <View style={styles.titleRow}>
                <Text style={styles.topicTitle} accessibilityRole="header">
                  {topicName}
                </Text>
              </View>

              {/* Topic Description */}
              {topicDescription && <Text style={styles.topicDescription}>{topicDescription}</Text>}

              {/* Empty State */}
              <View style={styles.emptyContainer}>
                <Text style={styles.emptyText}>No Bible references available for this topic.</Text>
              </View>
            </>
          )}
          <BottomLogo />
        </Pressable>
      </ScrollView>

      {/* Progress Bar */}
      <ReadingProgressBar progress={progress} sidePadding={pageMargin} />

      {/* Floating Navigation Buttons - Replaced custom implementation with standard FAB */}
      <FloatingActionButtons
        onPrevious={onNavigatePrev || (() => {})}
        onNext={onNavigateNext || (() => {})}
        showPrevious={hasPrevTopic}
        showNext={hasNextTopic}
        visible={visible}
      />

      {/* No WordDefinitionTooltip here on purpose — the screen renders it. See `onWordDefine`. */}
    </View>
  );
}

/**
 * Create styles for TopicContentPanel
 */
function createStyles(
  headerSpecs: ReturnType<typeof getHeaderSpecs>,
  colors: ReturnType<typeof getColors>,
  insets: ReturnType<typeof useSafeAreaInsets>,
  pageMargin: number
) {
  const styles = StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    // The same header as the Bible page's left panel: one surface, one hairline, the title on
    // the panel's margin. The row starts right under the status bar, as it does there
    header: {
      paddingTop: Math.max(insets.top, spacing.md),
      paddingBottom: spacing.sm,
      paddingHorizontal: pageMargin,
      backgroundColor: headerSpecs.backgroundColor,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: headerSpecs.lineColor,
    },
    headerContent: {
      height: headerSpecs.rowHeight,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    headerTitle: {
      flexShrink: 1,
      fontSize: typography.screenTitle.fontSize,
      fontWeight: headerSpecs.titleFontWeight,
      color: headerSpecs.titleColor,
    },
    scrollView: {
      flex: 1,
    },
    // The same margins as the Bible page's left panel, so the text lines up with the title
    scrollContent: {
      flexGrow: 1,
      paddingHorizontal: pageMargin,
      paddingTop: pageSpecs.topGap,
      paddingBottom: 60,
    },
    titleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: spacing.xxl,
    },
    topicTitle: {
      flex: 1,
      fontSize: fontSizes.displayMedium,
      fontWeight: fontWeights.semibold,
      lineHeight: lineHeights.displayMedium,
      color: colors.textHeading,
    },
    topicDescription: {
      fontSize: fontSizes.body,
      lineHeight: lineHeights.body,
      color: colors.textSecondary,
      marginBottom: spacing.xxl,
    },
    referencesContainer: {
      marginBottom: spacing.xxxl,
    },
    emptyContainer: {
      padding: spacing.xxl,
      alignItems: 'center',
    },
    emptyText: {
      fontSize: fontSizes.body,
      color: colors.textSecondary,
      textAlign: 'center',
    },
    // navButtonsContainer style removed as we use FloatingActionButtons component
  });

  const verseNumberStyle = {
    fontSize: fontSizes.bodyLarge,
    fontWeight: fontWeights.semibold,
    color: colors.textTertiary,
    marginRight: spacing.xs / 2,
  };

  const markdownStyles = StyleSheet.create({
    // The same values as the phone topic page's (TopicPage), so plain content reads the same
    body: {
      fontSize: fontSizes.bodyLarge,
      lineHeight: fontSizes.bodyLarge * lineHeights.scripture,
      color: colors.textBody,
    },
    heading1: {
      fontSize: fontSizes.heading1,
      fontWeight: fontWeights.semibold,
      lineHeight: lineHeights.heading1,
      color: colors.textHeading,
      marginTop: spacing.xxl,
      marginBottom: spacing.md,
    },
    heading2: {
      fontSize: fontSizes.heading2,
      fontWeight: fontWeights.semibold,
      lineHeight: lineHeights.heading2,
      color: colors.textHeading,
      marginTop: readingSpecs.sectionGap,
      marginBottom: readingSpecs.headingGap,
    },
    heading3: {
      fontSize: fontSizes.bodyLarge,
      fontWeight: fontWeights.semibold,
      lineHeight: lineHeights.bodyLarge,
      color: colors.textHeading,
      marginTop: readingSpecs.subheadingGap,
      marginBottom: readingSpecs.headingGap,
    },
    paragraph: {
      fontSize: fontSizes.bodyLarge,
      lineHeight: fontSizes.bodyLarge * lineHeights.scripture,
      color: colors.textBody,
      marginBottom: spacing.md,
    },
    list_item: {
      fontSize: fontSizes.bodyLarge,
      lineHeight: fontSizes.bodyLarge * lineHeights.scripture,
      color: colors.textBody,
      marginBottom: spacing.xs,
    },
    bullet_list: {
      marginBottom: spacing.md,
    },
    ordered_list: {
      marginBottom: spacing.md,
    },
    strong: verseNumberStyle,
    em: {
      fontStyle: 'italic',
    },
    blockquote: {
      // Drawn by QuoteBlock (gold rule sized to the text); only the spacing is set here
      marginVertical: spacing.md,
    },
  });

  return { styles, markdownStyles };
}

export default TopicContentPanel;
