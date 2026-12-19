/**
 * BibleExplanationsPanel Component
 *
 * Right panel for split view that displays AI-generated explanations
 * for Bible chapters. Includes tab selector and scrollable content.
 *
 * Features:
 * - Dark header bar with menu icon
 * - Tab selector for Summary/By Line/Study/Visuals modes
 * - Scrollable explanation content area
 *
 * @see Spec: agent-os/specs/landscape-tablet-optimization/plan.md
 */

import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  GestureResponderEvent,
  HostInstance,
  NativeScrollEvent,
  NativeSyntheticEvent,
  ScrollViewInstance,
} from 'react-native';
import {
  Animated,
  findNodeHandle,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SkeletonLoader } from '@/components/bible/SkeletonLoader';
import { OfflineContentUnavailable } from '@/components/offline/OfflineContentUnavailable';
import { Icon } from '@/components/ui/Icon';
import { Tappable } from '@/components/ui/Tappable';
import { useTheme } from '@/contexts/ThemeContext';
import { BOTTOM_THRESHOLD } from '@/hooks/bible/use-fab-visibility';
import { useFontSize } from '@/hooks/bible/use-font-size';
import { useNativeText } from '@/hooks/bible/use-native-text';
import { useOfflineStatus } from '@/hooks/bible/use-offline-status';
import { useBibleVersion } from '@/hooks/use-bible-version';
import { usePageMargin } from '@/hooks/use-page-margin';
import { usePreferredLanguage } from '@/hooks/use-preferred-language';
import { Markdown } from '@/lib/markdown/Markdown';
import { useBibleByLine, useBibleSummary } from '@/src/api';
import {
  fontSizes,
  fontWeights,
  type getColors,
  getHeaderSpecs,
  getSplitViewSpecs,
  iconSizes,
  labelWeightOf,
  lineHeights,
  pillSpecs,
  spacing,
  typography,
} from '@/theme/tokens';
import type { ContentTabType } from '@/types/bible';
import { computeByLineJumpY } from '@/utils/bible/byLineJump';
import { parseByLineSections } from '@/utils/bible/parseByLineExplanation';
import { AudioInlineEntry } from './AudioInlineEntry';
import { ByLineSection, ByLineToggleAll, useByLineExpansion } from './ByLineSections';
import { createInsightMarkdownStyles } from './insightMarkdownStyles';
import { ShareButton } from './ShareButton';
import { StudyPanel } from './StudyPanel';
import { VerseJumpButton } from './VerseJumpButton';
import { bookHasVisuals, VisualsPanel } from './VisualsPanel';

/**
 * Tab configuration for explanation types. The Visuals tab is appended
 * at render time for books with curated visuals (see `bookHasVisuals`);
 * keeping it out of the base list lets the indicator math below match
 * tab count.
 */
type TabDef = { id: ContentTabType; label: string };
const BASE_TABS: readonly TabDef[] = [
  { id: 'summary', label: 'Summary' },
  { id: 'byline', label: 'By Line' },
  { id: 'study', label: 'Study' },
];
const VISUALS_TAB: TabDef = { id: 'visuals', label: 'Visuals' };

/**
 * The track's inset is also the gap between two tabs, so one number drives the
 * tab widths and the indicator's slide distance.
 */
const TAB_GAP = pillSpecs.switcher.inset;

/** The tabs share the panel's width; below this each, the row scrolls sideways instead */
const TAB_MIN_WIDTH = 100;

/** A tab is 36 tall inside the 44 track; the slop gives it the full track height to tap. */
const TAB_HIT_SLOP = { top: pillSpecs.switcher.inset, bottom: pillSpecs.switcher.inset };

/**
 * Props for BibleExplanationsPanel
 */
export interface BibleExplanationsPanelProps {
  /** Book ID for fetching explanations */
  bookId: number;

  /** Chapter number for fetching explanations */
  chapterNumber: number;

  /** Book name for display */
  bookName: string;

  /** Currently active tab */
  activeTab: ContentTabType;

  /** Callback when tab changes */
  onTabChange: (tab: ContentTabType) => void;

  /**
   * True while a tab switch transition is pending in the parent. Drives a
   * skeleton overlay so the user sees immediate visual feedback that the
   * content is changing, even though React keeps the old tab visible while
   * the new tree reconciles in the background.
   */
  isTabPending?: boolean;

  /** Callback when menu button is pressed */
  onMenuPress?: () => void;

  /** Callback for scroll events (for FAB visibility control) */
  onScroll?: (velocity: number, isAtBottom: boolean) => void;

  /** Callback for tap events (for FAB visibility control) */
  onTap?: () => void;

  /**
   * Drives the verse-jump pill fade. Pass the same `fabVisible` state used
   * by the chapter-nav scroll arrows so the pill auto-hides on the same
   * trigger (VERA-39 / VERA-36). Defaults to `true` for callers that don't
   * track FAB visibility.
   */
  fabVisible?: boolean;

  /**
   * Called when the user taps the verse-jump pill. Wire to `showButtons`
   * from `useFABVisibility` so the arrows and the pill re-show together.
   */
  onFABInteraction?: () => void;

  /** Test ID for testing */
  testID?: string;
}

/**
 * BibleExplanationsPanel Component
 *
 * Displays AI-generated explanations in the right panel of split view.
 */
/** A By Line section's fold key: its verse plus position, since a verse can head two sections. */
function byLineSectionId(section: { verseNumber: number }, index: number): string {
  return `${section.verseNumber}-${index}`;
}

export function BibleExplanationsPanel({
  bookId,
  chapterNumber,
  bookName,
  activeTab,
  onTabChange,
  isTabPending = false,
  onMenuPress,
  onScroll,
  onTap,
  fabVisible = true,
  onFABInteraction,
  testID = 'bible-explanations-panel',
}: BibleExplanationsPanelProps) {
  const { mode, colors } = useTheme();
  const { isOffline } = useOfflineStatus();
  const insets = useSafeAreaInsets();
  const { fontSize: userFontSize } = useFontSize();
  const specs = useMemo(() => getSplitViewSpecs(mode), [mode]);
  const headerSpecs = useMemo(() => getHeaderSpecs(mode), [mode]);
  const pageMargin = usePageMargin();
  const { styles, markdownStyles } = useMemo(
    () => createStyles(specs, headerSpecs, colors, insets, userFontSize, pageMargin),
    [specs, headerSpecs, colors, insets, userFontSize, pageMargin]
  );
  const language = usePreferredLanguage();

  // Visuals tab is gated per-book; check once per render. Computed
  // here (not deferred to the JSX) because the tab list, indicator
  // math, and slide animation all depend on the final tab count.
  const hasVisuals = bookHasVisuals(bookId);
  const tabs: readonly TabDef[] = hasVisuals ? [...BASE_TABS, VISUALS_TAB] : BASE_TABS;

  // Animation for sliding tab indicator
  const getTabIndex = (tab: ContentTabType) => tabs.findIndex((t) => t.id === tab);
  const slideAnim = useRef(new Animated.Value(getTabIndex(activeTab))).current;
  const [tabWidth, setTabWidth] = useState(0);

  // Track last scroll position and timestamp for velocity calculation
  const lastScrollY = useRef(0);
  const lastScrollTime = useRef(Date.now());

  // Track touch start time and position to differentiate tap from scroll
  const touchStartTime = useRef(0);
  const touchStartY = useRef(0);

  // Separate scroll refs per tab to maintain independent scroll positions
  const summaryScrollRef = useRef<ScrollViewInstance>(null);
  const byLineScrollRef = useRef<ScrollViewInstance>(null);
  const studyScrollRef = useRef<ScrollViewInstance>(null);
  const visualsScrollRef = useRef<ScrollViewInstance>(null);

  // Quick-verse-jump: refs to each rendered By Line verse-section View.
  // Populated when byline content is split into per-verse sections below.
  // Reset on chapter swap so stale nodes can't be reached.
  const byLineSectionRefs = useRef<Record<number, HostInstance | null>>({});

  // Reset all scroll positions only when chapter changes (not on tab switch)
  // biome-ignore lint/correctness/useExhaustiveDependencies: deps are intentional triggers for scroll reset
  useEffect(() => {
    summaryScrollRef.current?.scrollTo({ y: 0, animated: false });
    byLineScrollRef.current?.scrollTo({ y: 0, animated: false });
    studyScrollRef.current?.scrollTo({ y: 0, animated: false });
    visualsScrollRef.current?.scrollTo({ y: 0, animated: false });
    byLineSectionRefs.current = {};
  }, [bookId, chapterNumber]);

  // Animate indicator when active tab changes
  useEffect(() => {
    const targetIndex = getTabIndex(activeTab);
    Animated.spring(slideAnim, {
      toValue: targetIndex,
      useNativeDriver: true,
      friction: 8,
      tension: 50,
    }).start();
    // biome-ignore lint/correctness/useExhaustiveDependencies: React Compiler handles memoization of getTabIndex
  }, [activeTab, slideAnim, getTabIndex]);

  // Active Bible version drives the verse-injection inside the AI
  // explanations — without it the backend defaults to NASB1995, so a
  // Romanian/German/etc. user would see English verse quotes inside
  // their otherwise-localized commentary.
  const { bibleVersion } = useBibleVersion();

  // Fetch explanations based on active tab.
  //
  // Note: we destructure BOTH `isLoading` and `isPending`. `isLoading` is
  // `isPending && isFetching` — it stays false during the synchronous
  // render that flips `enabled` from false→true (the fetch is scheduled
  // in an effect that runs AFTER render). That leaves a one-frame window
  // where `data` is undefined AND `isLoading` is false, which used to
  // render nothing → user sees a blank Insight tab on first switch from
  // Bible (Andy 2026-05-24 repro: "typically on app startup"). Using
  // `isPending` for the skeleton gate covers the gap — it's true the
  // moment the query exists without data, regardless of fetch state.
  const {
    data: summaryData,
    isLoading: summaryLoading,
    isPending: summaryPending,
  } = useBibleSummary(bookId, chapterNumber, bibleVersion, {
    enabled: activeTab === 'summary',
    language,
  });

  const {
    data: byLineData,
    isLoading: byLineLoading,
    isPending: byLinePending,
  } = useBibleByLine(bookId, chapterNumber, bibleVersion, {
    enabled: activeTab === 'byline',
    language,
  });

  // Handle tab change with haptic feedback. The parent's onTabChange is
  // expected to wrap setActiveTab in a useTransition so React doesn't block
  // on the heavy markdown reconciliation; `isTabPending` then drives the
  // skeleton overlay below.
  const handleTabChange = (tab: ContentTabType) => {
    if (tab === activeTab) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onTabChange(tab);
  };

  // Per-tab content extraction
  const extractContent = (data: unknown): string | null => {
    if (!data) return null;
    if (typeof data === 'object' && data !== null && 'content' in data) {
      return (data as { content: string }).content;
    }
    return null;
  };

  const summaryContent = extractContent(summaryData);
  const byLineContent = extractContent(byLineData);

  // Quick-verse-jump for the By Line tab (VERA-36): desktop / split-view path.
  // ChapterPage handles the phone-portrait path; this panel covers
  // landscape-tablet and web desktop (width >= 900dp, see
  // utils/device-detection.ts -> shouldUseSplitView).
  const byLineSections = useMemo(() => {
    if (!byLineContent) return [] as ReturnType<typeof parseByLineSections>;
    return parseByLineSections(byLineContent, chapterNumber);
  }, [byLineContent, chapterNumber]);

  const byLineVerses = useMemo(
    () => byLineSections.map((section) => section.verseNumber).filter((v) => v > 0),
    [byLineSections]
  );

  // Which By Line verses are folded; a new chapter opens with all of them unfolded.
  const byLineExpansion = useByLineExpansion(`${bookId}:${chapterNumber}`);

  const handleByLineVerseJump = useCallback((verseNumber: number) => {
    const node = byLineSectionRefs.current[verseNumber];
    const scrollView = byLineScrollRef.current;
    if (!node || !scrollView) return;

    // react-native-web's `View.measureLayout` is a no-op stub, so the native
    // path silently fails on web. On web, read positions from the DOM via
    // getBoundingClientRect + the ScrollView's scrollTop. Mirrors the logic
    // in ChapterPage.tsx.
    if (Platform.OS === 'web') {
      const scrollNode = (
        scrollView as unknown as { getScrollableNode?: () => HTMLElement | null }
      ).getScrollableNode?.();
      const sectionEl = node as unknown as HTMLElement;
      if (scrollNode && typeof sectionEl.getBoundingClientRect === 'function') {
        const sRect = scrollNode.getBoundingClientRect();
        const nRect = sectionEl.getBoundingClientRect();
        const y = computeByLineJumpY(
          { top: sRect.top, scrollTop: scrollNode.scrollTop },
          { top: nRect.top },
          spacing.md
        );
        scrollView.scrollTo({ y, animated: true });
      }
      return;
    }

    const scrollHandle = findNodeHandle(scrollView);
    if (scrollHandle == null) return;
    (
      node as unknown as {
        measureLayout: (
          node: number,
          onSuccess: (x: number, y: number, w: number, h: number) => void,
          onFail: () => void
        ) => void;
      }
    ).measureLayout(
      scrollHandle,
      (_x, y) => {
        scrollView.scrollTo({ y: Math.max(0, y - spacing.md), animated: true });
      },
      () => {}
    );
  }, []);

  /**
   * Handle touch start - record time and position
   * Used to differentiate tap from scroll gestures
   */
  const handleTouchStart = (event: GestureResponderEvent) => {
    touchStartTime.current = Date.now();
    touchStartY.current = event.nativeEvent.pageY;
  };

  /**
   * Handle touch end - detect if it was a tap (not a scroll)
   * A tap is defined as:
   * - Touch duration < 200ms
   * - Movement < 10 pixels
   * Matches logic from ChapterPage.tsx for consistent behavior
   */
  const handleTouchEnd = (event: GestureResponderEvent) => {
    if (!onTap) return;

    const touchDuration = Date.now() - touchStartTime.current;
    const touchMovement = Math.abs(event.nativeEvent.pageY - touchStartY.current);

    // Only trigger tap if it was quick and didn't move much
    if (touchDuration < 200 && touchMovement < 10) {
      onTap();
    }
  };

  /**
   * Handle scroll events - calculate velocity and check if at bottom
   * Matches logic from ChapterPage.tsx for consistent FAB behavior
   */
  const handleInternalScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!onScroll) return;

    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    const currentScrollY = contentOffset.y;
    const currentTime = Date.now();

    // Calculate scroll velocity (pixels per second)
    const timeDelta = currentTime - lastScrollTime.current;
    const scrollDelta = currentScrollY - lastScrollY.current;
    const velocity = timeDelta > 0 ? (scrollDelta / timeDelta) * 1000 : 0;

    // Check if at bottom
    const scrollHeight = contentSize.height - layoutMeasurement.height;
    const isAtBottom = scrollHeight - currentScrollY <= BOTTOM_THRESHOLD;

    // Update refs
    lastScrollY.current = currentScrollY;
    lastScrollTime.current = currentTime;

    // Call parent callback
    onScroll(velocity, isAtBottom);
  };

  return (
    <View
      style={styles.container}
      testID={testID}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {/* Header Bar */}
      <View style={styles.header}>
        <View style={styles.headerContent}>
          <ShareButton
            bookId={bookId}
            chapterNumber={chapterNumber}
            bookName={bookName}
            insightType={activeTab}
            size={20}
            color={headerSpecs.iconColor}
            testID={`${testID}-share-button`}
          />
          <View style={{ flex: 1 }} />
          {onMenuPress && (
            <Tappable
              style={styles.menuButton}
              onPress={onMenuPress}
              accessibilityLabel="Open menu"
              accessibilityRole="button"
              testID={`${testID}-menu-button`}
            >
              <Icon name="menu" size={iconSizes.header} color={headerSpecs.iconColor} />
            </Tappable>
          )}
        </View>
      </View>

      {/* Tab Selector */}

      <View style={styles.tabContainer}>
        {/* Horizontal scroll so the fixed-width pills can be reached by
            scrolling sideways when the right panel is narrowed, instead of
            being clipped off the edge (MOBILE-1001 #1). Centred while they
            fit via the content container. */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabScrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View
            style={[
              styles.tabsRow,
              { minWidth: tabs.length * TAB_MIN_WIDTH + (tabs.length + 1) * TAB_GAP },
            ]}
            onLayout={(event) => {
              const { width } = event.nativeEvent.layout;
              // The track has the switcher inset (4) on each side and the
              // same gap between tabs, so usable width = W - 8 - (N-1)*4
              // for N tabs.
              const n = tabs.length;
              const usableWidth = width - TAB_GAP * 2 - (n - 1) * TAB_GAP;
              setTabWidth(usableWidth / n);
            }}
          >
            {/* Sliding active indicator. Animation indices match `tabs` order. */}
            <Animated.View
              style={[
                styles.slidingIndicator,
                {
                  width: tabWidth,
                  transform: [
                    {
                      translateX: slideAnim.interpolate({
                        // inputRange must be monotonically increasing
                        // with length === outputRange.length; both built
                        // from `tabs.length` so this scales with the
                        // optional Visuals tab.
                        inputRange: tabs.length < 2 ? [0, 1] : tabs.map((_, i) => i),
                        outputRange:
                          tabs.length < 2
                            ? [0, tabWidth + TAB_GAP]
                            : tabs.map((_, i) => i * (tabWidth + TAB_GAP)),
                      }),
                    },
                  ],
                },
              ]}
            />

            {tabs.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <Tappable
                  key={tab.id}
                  // Equal widths taken from the measured track, the same number the gold
                  // indicator uses, so each label is centred on it whatever its length
                  style={[styles.tab, tabWidth > 0 && { flex: 0, width: tabWidth }]}
                  onPress={() => handleTabChange(tab.id)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: isActive }}
                  testID={`${testID}-tab-${tab.id}`}
                  hitSlop={TAB_HIT_SLOP}
                >
                  <Text
                    style={[
                      styles.tabText,
                      isActive ? styles.tabTextActive : styles.tabTextInactive,
                    ]}
                  >
                    {tab.label}
                  </Text>
                </Tappable>
              );
            })}
          </View>
        </ScrollView>
      </View>

      {/* Content Area — one ScrollView per tab for independent scroll
          positions. Wrapped in a relative-positioned flex-1 View so the
          transition skeleton at the bottom can be absolutely positioned
          over the tab content only (not the header/tabs above). */}
      <View style={styles.contentArea}>
        {(
          [
            {
              key: 'summary' as const,
              type: 'summary',
              ref: summaryScrollRef,
              data: summaryContent,
              explanationId:
                summaryData && 'explanationId' in summaryData ? summaryData.explanationId : null,
              // OR with isPending so the skeleton covers the one-frame
              // window where the query has just been enabled but the
              // fetch hasn't kicked off yet. See destructure comment.
              loading: summaryLoading || (activeTab === 'summary' && summaryPending),
            },
            {
              key: 'byline' as const,
              type: 'byline',
              ref: byLineScrollRef,
              data: byLineContent,
              explanationId:
                byLineData && 'explanationId' in byLineData ? byLineData.explanationId : null,
              loading: byLineLoading || (activeTab === 'byline' && byLinePending),
            },
          ] as const
        ).map((tab) => (
          <ScrollView
            key={tab.key}
            ref={tab.ref}
            style={[styles.scrollView, activeTab !== tab.key && { display: 'none' }]}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={true}
            onScroll={activeTab === tab.key ? handleInternalScroll : undefined}
            scrollEventThrottle={16}
            testID={`${testID}-scroll-${tab.key}`}
          >
            {tab.loading ? (
              <SkeletonLoader />
            ) : tab.data ? (
              <>
                {tab.explanationId !== null ? (
                  <AudioInlineEntry
                    explanationId={tab.explanationId}
                    explanationType={tab.type}
                    bookId={bookId}
                    chapterNumber={chapterNumber}
                    language={language}
                    sourceHref={`/bible/${bookId}/${chapterNumber}`}
                  />
                ) : null}
                {tab.key === 'byline' && byLineSections.length > 0 ? (
                  <>
                    <ByLineToggleAll
                      allOpen={byLineExpansion.allOpen}
                      onPress={() => byLineExpansion.setAll(!byLineExpansion.allOpen)}
                      testID={`${testID}-byline-toggle-all`}
                    />
                    {byLineSections.map((section, index) => (
                      <ByLineSection
                        // biome-ignore lint/suspicious/noArrayIndexKey: stable within a single parsed render
                        key={`byline-section-${section.verseNumber}-${index}`}
                        markdown={section.markdown}
                        open={byLineExpansion.isOpen(byLineSectionId(section, index))}
                        onToggle={() => byLineExpansion.toggle(byLineSectionId(section, index))}
                        markdownStyles={markdownStyles}
                        sectionRef={(node) => {
                          if (node === null) {
                            delete byLineSectionRefs.current[section.verseNumber];
                          } else {
                            byLineSectionRefs.current[section.verseNumber] = node;
                          }
                        }}
                        testID={`byline-verse-section-${section.verseNumber}`}
                      />
                    ))}
                  </>
                ) : (
                  <Markdown style={markdownStyles}>{tab.data}</Markdown>
                )}
              </>
            ) : isOffline ? (
              <OfflineContentUnavailable contentType="explanation" />
            ) : (
              <View style={styles.emptyContainer}>
                <Text style={styles.emptyText}>No explanations available for this chapter.</Text>
              </View>
            )}
          </ScrollView>
        ))}

        {/* Study tab — bundled content from @versemate/studies (no API fetch,
          no loading state, no offline concerns). Always mounted, hidden
          when not active so its scroll position persists across tab
          switches like the other 3 tabs. */}
        <ScrollView
          ref={studyScrollRef}
          style={[styles.scrollView, activeTab !== 'study' && { display: 'none' }]}
          contentContainerStyle={styles.panelScrollContent}
          showsVerticalScrollIndicator={true}
          onScroll={activeTab === 'study' ? handleInternalScroll : undefined}
          scrollEventThrottle={16}
          testID={`${testID}-scroll-study`}
        >
          <StudyPanel bookId={bookId} chapter={chapterNumber} testID={`${testID}-study`} />
        </ScrollView>

        {/* Visuals tab — bundled content from @versemate/visuals. Only
          mounted for books in BOOKS_WITH_VISUALS (most are), gated by
          `hasVisuals`. Same hidden-not-unmounted pattern as Study so the
          lightbox state and scroll position survive tab switches. */}
        {hasVisuals ? (
          <ScrollView
            ref={visualsScrollRef}
            style={[styles.scrollView, activeTab !== 'visuals' && { display: 'none' }]}
            contentContainerStyle={styles.panelScrollContent}
            showsVerticalScrollIndicator={true}
            onScroll={activeTab === 'visuals' ? handleInternalScroll : undefined}
            scrollEventThrottle={16}
            testID={`${testID}-scroll-visuals`}
          >
            <VisualsPanel
              bookId={bookId}
              chapter={chapterNumber}
              bookName={bookName}
              testID={`${testID}-visuals`}
            />
          </ScrollView>
        ) : null}

        {/* Quick-verse-jump FAB (VERA-36): byline-only. No chapter-nav row
          beneath this ScrollView in split / desktop right panel, so use a
          tighter bottom offset than the phone-portrait default.
          Fades with the scroll-arrow auto-hide (VERA-39 / VERA-36 parity). */}
        {activeTab === 'byline' && (
          <VerseJumpButton
            verses={byLineVerses}
            onSelect={handleByLineVerseJump}
            visible={fabVisible}
            onInteraction={onFABInteraction}
            bottomOffset={spacing.lg}
            testID={`${testID}-verse-jump`}
          />
        )}

        {/* Transition skeleton overlay — shown while the parent's tab-switch
          transition is reconciling. Covers the tab content area only; the
          tabs row above stays interactive. */}
        {isTabPending && (
          <View
            style={styles.transitionSkeleton}
            pointerEvents="none"
            testID={`${testID}-tab-transition-skeleton`}
          >
            <SkeletonLoader />
          </View>
        )}
      </View>
    </View>
  );
}

/**
 * Create styles for BibleExplanationsPanel
 */
function createStyles(
  specs: ReturnType<typeof getSplitViewSpecs>,
  headerSpecs: ReturnType<typeof getHeaderSpecs>,
  colors: ReturnType<typeof getColors>,
  insets: ReturnType<typeof useSafeAreaInsets>,
  userFontSize: number,
  pageMargin: number
) {
  const styles = StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    // The same header as the left panel's and the portrait page's: one surface, one hairline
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
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      height: headerSpecs.rowHeight,
      width: '100%',
    },
    headerTitle: {
      fontSize: typography.screenTitle.fontSize,
      fontWeight: typography.screenTitle.fontWeight,
      color: specs.headerTextColor,
      flex: 1,
    },
    headerActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      marginRight: spacing.sm,
    },
    menuButton: {
      minWidth: 44,
      minHeight: 44,
      justifyContent: 'center',
      alignItems: 'center',
      // The menu icon, not its 44 tap area, sits on the panel's margin
      marginRight: -(44 - iconSizes.header) / 2,
    },
    tabContainer: {
      backgroundColor: colors.background,
      paddingHorizontal: pageMargin,
      paddingTop: pillSpecs.switcher.topGap,
      paddingBottom: pillSpecs.switcher.bandGap,
    },
    // The track fills the panel's width, as it fills the page in portrait; when the panel is
    // narrowed below the tabs' minimum, the row scrolls sideways instead of being clipped (#1).
    tabScrollContent: {
      flexGrow: 1,
    },
    // The switcher track (pillSpecs.switcher): 44 tall, tabs inset by 4 on every side.
    tabsRow: {
      backgroundColor: colors.tabTrack,
      borderRadius: pillSpecs.radius,
      height: pillSpecs.switcher.height,
      padding: pillSpecs.switcher.inset,
      flexDirection: 'row',
      gap: TAB_GAP,
      position: 'relative',
      flex: 1,
    },
    slidingIndicator: {
      position: 'absolute',
      height: pillSpecs.switcher.tabHeight,
      backgroundColor: colors.gold,
      borderRadius: pillSpecs.radius,
      top: pillSpecs.switcher.inset,
      left: pillSpecs.switcher.inset,
    },
    tab: {
      flex: 1,
      borderRadius: pillSpecs.radius,
      paddingHorizontal: spacing.sm,
      justifyContent: 'center',
      alignItems: 'center',
      height: pillSpecs.switcher.tabHeight,
      backgroundColor: 'transparent',
      zIndex: 1,
    },
    tabText: {
      fontSize: pillSpecs.switcher.labelFontSize,
      fontWeight: labelWeightOf(colors),
      lineHeight: lineHeights.bodySmall,
    },
    tabTextActive: {
      color: colors.onGold,
      fontWeight: fontWeights.onGold,
    },
    tabTextInactive: {
      color: colors.textPrimary,
    },
    scrollView: {
      flex: 1,
    },
    contentArea: {
      flex: 1,
      position: 'relative',
    },
    transitionSkeleton: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: colors.background,
    },
    // The same margins as the portrait page, so the text lines up with the tabs above it
    scrollContent: {
      flexGrow: 1,
      paddingHorizontal: pageMargin,
      paddingTop: pillSpecs.switcher.contentGap - pillSpecs.switcher.bandGap,
      paddingBottom: 60,
    },
    // For a panel that brings its own side and top padding (Study, Visuals)
    panelScrollContent: {
      flexGrow: 1,
      paddingBottom: 60,
    },
    emptyContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      padding: spacing.xxl,
    },
    emptyText: {
      fontSize: fontSizes.body,
      color: colors.textSecondary,
      textAlign: 'center',
    },
  });

  // The reading text of Summary and By Line is the phone page's, not a copy of it: the same
  // colours, sizes and gaps, scaled by the same font-size setting
  const markdownStyles = createInsightMarkdownStyles(colors, userFontSize, pageMargin);

  return { styles, markdownStyles };
}

export default BibleExplanationsPanel;
