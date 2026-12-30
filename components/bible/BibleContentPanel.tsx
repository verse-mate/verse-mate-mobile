/**
 * BibleContentPanel Component
 *
 * Left panel for split view that displays Bible chapter content.
 * Wraps the SimpleChapterPager for swipe navigation in landscape/tablet layout.
 *
 * Features:
 * - Dark header bar with book/chapter dropdown
 * - SimpleChapterPager for swipe navigation (V3)
 * - Progress bar showing reading position
 * - Floating navigation buttons for prev/next chapter
 *
 * @see Spec: agent-os/specs/landscape-tablet-optimization/plan.md
 * @see Spec: agent-os/specs/2026-02-01-chapter-header-slide-sync-v3/spec.md
 */

import * as Haptics from 'expo-haptics';
import { useCallback, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChapterPage } from '@/components/bible/ChapterPage';
import { FloatingActionButtons } from '@/components/bible/FloatingActionButtons';
import { SimpleChapterPager } from '@/components/bible/SimpleChapterPager';
import type { PullOn } from '@/components/reading-plans/pull-on';
import { Icon } from '@/components/ui/Icon';
import { ReadingProgressBar } from '@/components/ui/ReadingProgressBar';
import { Tappable } from '@/components/ui/Tappable';
import { useTheme } from '@/contexts/ThemeContext';
import { useBookProgress } from '@/hooks/bible';
import { useBibleVersion } from '@/hooks/use-bible-version';
import { usePageMargin } from '@/hooks/use-page-margin';
import { useBibleTestaments } from '@/src/api';
import {
  fontSizes,
  type getColors,
  getHeaderSpecs,
  iconSpecs,
  spacing,
  typography,
} from '@/theme/tokens';

/**
 * Props for BibleContentPanel
 */
export interface BibleContentPanelProps {
  /** Book ID (1-66) */
  bookId: number;

  /** Chapter number */
  chapterNumber: number;

  /** Book name for display in header */
  bookName: string;

  /** Total chapters in the book */
  totalChapters: number;

  /** Whether navigation to previous chapter is possible */
  canGoPrevious: boolean;

  /** Whether navigation to next chapter is possible */
  canGoNext: boolean;

  /** Callback when header dropdown is pressed (for navigation modal) */
  onHeaderPress?: () => void;

  /** Callback when page changes from swipe */
  onPageChange: (bookId: number, chapterNumber: number) => void;

  /** Callback when navigating to previous chapter */
  onNavigatePrev?: () => void;

  /** Callback when navigating to next chapter */
  onNavigateNext?: () => void;

  /** Callback when user scrolls */
  onScroll?: (velocity: number, isAtBottom: boolean, pane?: 'bible' | 'insight') => void;
  onChapterFitsScreen?: (bookId: number, chapterNumber: number, fits: boolean) => void;

  /** Callback when user taps */
  onTap?: () => void;

  /** Target verse to scroll to */
  targetVerse?: number;

  /** Target end verse for multi-verse highlights */
  targetEndVerse?: number;
  /** See ChapterPage's targetKey. */
  targetKey?: number;
  /** Mark the target verse (typed search reference) instead of opening its tooltip */
  markTargetVerse?: boolean;

  /** Whether navigation buttons should be visible (fades in/out based on user interaction) */
  visible?: boolean;
  showChapterButtons?: boolean;
  passageEndVerse?: number;
  onPassageEnd?: () => void;
  /** See ChapterPage's pullOn. */
  pullOn?: PullOn | null;

  /** Test ID for testing */
  testID?: string;
}

/**
 * BibleContentPanel Component
 *
 * Displays Bible chapter content in the left panel of split view.
 * This is the "Bible reading" side in landscape/tablet mode.
 */
export function BibleContentPanel({
  bookId,
  chapterNumber,
  bookName,
  totalChapters,
  canGoPrevious,
  canGoNext,
  onHeaderPress,
  onPageChange,
  onNavigatePrev,
  onNavigateNext,
  onScroll,
  onChapterFitsScreen,
  onTap,
  targetVerse,
  targetEndVerse,
  targetKey,
  markTargetVerse = false,
  visible = true,
  showChapterButtons = true,
  passageEndVerse,
  onPassageEnd,
  pullOn,
  testID = 'bible-content-panel',
}: BibleContentPanelProps) {
  const { mode, colors } = useTheme();
  const insets = useSafeAreaInsets();
  const headerSpecs = useMemo(() => getHeaderSpecs(mode), [mode]);
  const pageMargin = usePageMargin();
  const styles = createStyles(headerSpecs, colors, insets, pageMargin);
  const { bibleVersion } = useBibleVersion();

  // Fetch book metadata for SimpleChapterPager
  const { data: booksMetadata } = useBibleTestaments();

  // Calculate progress percentage
  const { progress } = useBookProgress(bookId, chapterNumber, totalChapters);

  // Handle previous navigation
  const handlePrevious = () => {
    if (canGoPrevious) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      onNavigatePrev?.();
    } else {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    }
  };

  // Handle next navigation
  const handleNext = () => {
    if (canGoNext) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      onNavigateNext?.();
    } else {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    }
  };

  // Render chapter page content for SimpleChapterPager
  // In split view, the left panel always shows 'bible' view (explanations are on the right)
  const renderChapterPage = useCallback(
    (pageBookId: number, pageChapterNumber: number) => {
      const isCurrent = pageBookId === bookId && pageChapterNumber === chapterNumber;
      return (
        <ChapterPage
          bookId={pageBookId}
          chapterNumber={pageChapterNumber}
          activeTab="summary"
          activeView="bible"
          onScroll={onScroll}
          onChapterFitsScreen={onChapterFitsScreen}
          onTap={onTap}
          isPreloading={!isCurrent}
          passageEndVerse={isCurrent ? passageEndVerse : undefined}
          onPassageEnd={onPassageEnd}
          pullOn={isCurrent || pullOn === undefined ? pullOn : null}
          targetVerse={isCurrent ? targetVerse : undefined}
          targetEndVerse={isCurrent ? targetEndVerse : undefined}
          targetKey={isCurrent ? targetKey : undefined}
          markTargetVerse={markTargetVerse}
          hideChapterTitle
        />
      );
    },
    [
      onScroll,
      onChapterFitsScreen,
      onTap,
      passageEndVerse,
      onPassageEnd,
      pullOn,
      bookId,
      chapterNumber,
      targetVerse,
      targetEndVerse,
      targetKey,
      markTargetVerse,
    ]
  );

  return (
    <View style={styles.container} testID={testID}>
      {/* Header Bar */}
      <Tappable style={styles.header} onPress={onHeaderPress} testID={`${testID}-header`}>
        <View style={styles.headerContent}>
          <View style={styles.headerTitleRow}>
            <Text
              style={styles.headerTitle}
              numberOfLines={1}
              maxFontSizeMultiplier={headerSpecs.maxFontScale}
            >
              {bookName} {chapterNumber}
            </Text>
            <Icon
              name="chevron-down"
              size={iconSpecs.titleChevronSize}
              color={headerSpecs.iconColor}
            />
          </View>
          {bibleVersion ? (
            <Text style={styles.versionSubtitle} maxFontSizeMultiplier={headerSpecs.maxFontScale}>
              {bibleVersion}
            </Text>
          ) : null}
        </View>
      </Tappable>

      {/* SimpleChapterPager - V3 3-page window with linear navigation */}
      <View style={styles.pagerContainer}>
        <SimpleChapterPager
          bookId={bookId}
          chapterNumber={chapterNumber}
          bookName={bookName}
          booksMetadata={booksMetadata}
          onChapterChange={onPageChange}
          renderChapterPage={renderChapterPage}
        />
      </View>

      {/* Progress Bar */}
      <ReadingProgressBar progress={progress.percentage} sidePadding={pageMargin} />

      {showChapterButtons ? (
        <FloatingActionButtons
          onPrevious={handlePrevious}
          onNext={handleNext}
          showPrevious={canGoPrevious}
          showNext={canGoNext}
          visible={visible}
        />
      ) : null}
    </View>
  );
}

/**
 * Create styles for BibleContentPanel
 */
function createStyles(
  headerSpecs: ReturnType<typeof getHeaderSpecs>,
  colors: ReturnType<typeof getColors>,
  insets: ReturnType<typeof useSafeAreaInsets>,
  pageMargin: number
) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    // The reading header of the portrait page: same surface, hairline, title and version line
    // The two-panel view is short on height, so the row starts right under the status bar: the
    // inset already leaves air above it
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
      justifyContent: 'center',
      alignItems: 'flex-start',
    },
    headerTitleRow: {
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
    versionSubtitle: {
      fontSize: fontSizes.caption,
      fontWeight: headerSpecs.subtitleFontWeight,
      color: headerSpecs.subtitleColor,
      marginTop: 1,
    },
    pagerContainer: {
      flex: 1,
    },
  });
}

export default BibleContentPanel;
