/**
 * Topic Detail Screen
 *
 * Displays topic content with Bible references and AI-generated explanations.
 * Features similar structure to Bible chapter screen but adapted for topics.
 * Includes horizontal swipe navigation with global circular navigation across all categories.
 *
 * Architecture (V3 Rewrite):
 * - UI Layer: SimpleTopicPager renders pages, TopicHeader displays text from props
 * - State Layer: Local state with debounced URL sync (single source of truth)
 * - Logic Layer: useTopicNavigation calculates next/prev topics with circular wrap
 *
 * Global Circular Navigation:
 * - Topics from ALL categories (EVENT, PROPHECY, PARABLE, THEME) are combined into one sorted array
 * - Swiping backward from the first topic globally shows the last topic globally
 * - Swiping forward from the last topic globally shows the first topic globally
 * - FAB prev/next buttons are always enabled (no boundary restrictions)
 *
 * Route: /topics/[topicId]
 * Example: /topics/550e8400-e29b-41d4-a716-446655440000
 *
 * @see Spec: agent-os/specs/2026-02-01-chapter-header-slide-sync-v3/spec.md
 * @see components/topics/SimpleTopicPager.tsx - V3 3-page pager with circular navigation
 */

import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { t } from 'i18next';
import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from 'react';
import type { LayoutChangeEvent } from 'react-native';
import { Alert, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  interpolateColor,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BibleNavigationModal } from '@/components/bible/BibleNavigationModal';
import { ChapterContentTabs } from '@/components/bible/ChapterContentTabs';
import { FloatingActionButtons } from '@/components/bible/FloatingActionButtons';
import { HamburgerMenu } from '@/components/bible/HamburgerMenu';
import { OfflineIndicator } from '@/components/bible/OfflineIndicator';
import { SkeletonLoader } from '@/components/bible/SkeletonLoader';
import { WordDefinitionTooltip } from '@/components/bible/WordDefinitionTooltip';
import { LightStatusBar } from '@/components/reading-plans/ui';
import { SimpleTopicPager } from '@/components/topics/SimpleTopicPager';
import { TopicContentPanel } from '@/components/topics/TopicContentPanel';
import { TopicExplanationsPanel } from '@/components/topics/TopicExplanationsPanel';
import { TopicPage } from '@/components/topics/TopicPage';
import type { VersePress } from '@/components/topics/TopicText';
import { TopicVerseTooltip } from '@/components/topics/TopicVerseTooltip';
import { SplitView } from '@/components/ui/SplitView';
import { useTheme } from '@/contexts/ThemeContext';
import { useToast } from '@/contexts/ToastContext';
import { useActiveTab, useActiveView, useLastReadPosition } from '@/hooks/bible';
import { useFABVisibility } from '@/hooks/bible/use-fab-visibility';
import { useAllCachedTopics } from '@/hooks/topics/use-all-cached-topics';
import { useTopicNavigation } from '@/hooks/topics/use-topic-navigation';
import { useAuth } from '@/hooks/use-auth';
import { useDeviceInfo } from '@/hooks/use-device-info';
import { AnalyticsEvent, analytics } from '@/lib/analytics';
import { useTopicById } from '@/src/api';
import { fontSizes, fontWeights, type getColors, getHeaderSpecs, spacing } from '@/theme/tokens';
import type { ContentTabType } from '@/types/bible';
import type { TopicCategory } from '@/types/topics';
import { generateTopicShareUrl } from '@/utils/sharing/generate-topic-share-url';
import { generateTopicSlug } from '@/utils/topicSlugs';

/**
 * View mode type for Topic reading interface
 */
type ViewMode = 'bible' | 'explanations';

/**
 * Topic Detail Screen Component
 *
 * Handles:
 * - Loading topic details, references, and explanations from API
 * - Horizontal swipe navigation with global circular navigation across all categories
 * - Tab switching between explanation types (summary, byline, detailed)
 * - Navigation to other topics via modal or FAB buttons (always enabled)
 * - Split view layout for landscape/tablet mode
 */
export default function TopicDetailScreen() {
  const { colors } = useTheme();
  const styles = createStyles(colors);
  const { user } = useAuth();
  const { showToast } = useToast();

  // Derive isLoggedIn from user
  const isLoggedIn = user !== null;

  // Device info for split view detection
  const { useSplitView, splitRatio, setSplitRatio, splitViewMode, setSplitViewMode } =
    useDeviceInfo();

  // Extract topicId from route params
  const params = useLocalSearchParams<{ topicId: string; category?: string; tab?: string }>();
  const topicId = params.topicId;

  // Local state for immediate UI updates
  const [activeTopicId, setActiveTopicId] = useState(topicId);

  // Deferred topic id — fed to SimpleTopicPager so the heavy
  // 3-TopicPage reconciliation on swipe (markdown parse for the new
  // topic's content, ~1-3s) happens at deferred priority instead of
  // urgent. Header, FAB nav, and other lightweight surfaces keep
  // reading `activeTopicId` and update immediately. Mirror of the
  // Bible chapter screen's deferredBookId/deferredChapterNumber.
  const deferredActiveTopicId = useDeferredValue(activeTopicId);

  // Fetch ALL topics globally for circular navigation across all categories
  // Uses cached topics (seed DB fallback) so pager works even without API
  const { data: allTopics } = useAllCachedTopics();

  // Get current topic's category from the global topics array (needed for modal)
  // This updates immediately when swiping to a topic in a different category
  const currentTopicCategory = useMemo(() => {
    if (!allTopics || !activeTopicId) return (params.category as TopicCategory) || 'EVENT';
    const currentTopic = allTopics.find((t) => t.topic_id === activeTopicId);
    return (
      (currentTopic?.category as TopicCategory) || (params.category as TopicCategory) || 'EVENT'
    );
  }, [allTopics, activeTopicId, params.category]);

  // Get current topic's name from the global topics array (immediate fallback for header)
  // This updates immediately when swiping, before useTopicById refetches
  const currentTopicName = useMemo(() => {
    if (!allTopics || !activeTopicId) return '';
    const currentTopic = allTopics.find((t) => t.topic_id === activeTopicId);
    return currentTopic?.name || '';
  }, [allTopics, activeTopicId]);

  // Sync local state from params (deep links, back button)
  // biome-ignore lint/correctness/useExhaustiveDependencies: activeTopicId is intentionally omitted
  useEffect(() => {
    if (params.topicId && params.topicId !== activeTopicId) {
      setActiveTopicId(params.topicId);
    }
  }, [params.topicId]);

  // Debounced URL sync
  useEffect(() => {
    const timer = setTimeout(() => {
      if (params.topicId !== activeTopicId) {
        router.setParams({
          topicId: activeTopicId,
          category: currentTopicCategory,
        });
      }
    }, 1000); // Unified to 1000ms for consistency with Bible screen
    return () => clearTimeout(timer);
  }, [activeTopicId, currentTopicCategory, params.topicId]);

  // Get active tab from persistence (reuse Bible tab hook)
  const { activeTab, setActiveTab } = useActiveTab();

  // Get active view from persistence (Bible references vs Explanations view)
  const { activeView, setActiveView } = useActiveView();

  // Transitions for view/tab switches so the heavy topic-content
  // reconciliation (~300-500ms) doesn't block the tap.
  const [isViewPending, startViewTransition] = useTransition();
  const [isTabPending, startTabTransition] = useTransition();

  // Shared visual progress for the Bible/Insight toggle. Drives the
  // toggle pill (TopicHeader) and the content container opacities
  // (TopicPage) on the UI thread so the swap is visible the same frame
  // as the tap. Mirror of the Bible chapter screen setup.
  const toggleProgress = useSharedValue(activeView === 'bible' ? 0 : 1);

  // Shared visual progress for the inner Summary / By Line / Detailed
  // tab switch. Each tab's container reads this via useAnimatedStyle to
  // flip opacity on the UI thread (snap, no fade). Updated synchronously
  // in handleTabChange so the swap is visible the same frame as the tap.
  const activeTabProgress = useSharedValue<ContentTabType>(activeTab);

  // Sync activeTabProgress to activeTab for non-tap paths.
  useEffect(() => {
    activeTabProgress.value = activeTab;
  }, [activeTab, activeTabProgress]);

  // Animated style for the ChapterContentTabs wrapper — collapses to 0
  // height on Bible view, expands to natural height on Insight, driven
  // entirely on the UI thread.
  const tabsWrapperStyle = useAnimatedStyle(() => {
    'worklet';
    return {
      maxHeight: interpolate(toggleProgress.value, [0, 1], [0, 120]),
      opacity: toggleProgress.value,
    };
  });

  // Sync toggleProgress to activeView for non-tap paths (deep links,
  // modal-close resets, FAB navigation that sets bible). The tap path
  // drives toggleProgress synchronously and is idempotent here.
  useEffect(() => {
    toggleProgress.value = withTiming(activeView === 'bible' ? 0 : 1, {
      duration: 250,
      easing: Easing.out(Easing.cubic),
    });
  }, [activeView, toggleProgress]);

  // Handle deep-linked insight tab parameter
  // When user opens a shared topic insight URL, navigate to that specific tab
  const hasSetInitialTab = useRef(false);
  useEffect(() => {
    const deeplinkTab = params.tab;
    if (deeplinkTab && !hasSetInitialTab.current) {
      hasSetInitialTab.current = true;
      // Validate that the tab parameter is a valid ContentTabType
      if (deeplinkTab === 'summary' || deeplinkTab === 'byline' || deeplinkTab === 'detailed') {
        setActiveTab(deeplinkTab);
        // Force explanations view to show the insight tab
        if (activeView !== 'explanations') {
          setActiveView('explanations');
        }
      }
    }
  }, [params.tab, setActiveTab, activeView, setActiveView]);

  // Save reading position to AsyncStorage for app launch continuity
  const { savePosition } = useLastReadPosition();

  // Navigation modal state
  const [isNavigationModalOpen, setIsNavigationModalOpen] = useState(false);

  // Hamburger menu state
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  // Tooltip state
  const [selectedVerse, setSelectedVerse] = useState<VersePress | null>(null);
  const [tooltipVisible, setTooltipVisible] = useState(false);

  // Word-definition state lives HERE, at the screen root, not in the panels or in TopicPage.
  //
  // Those all sit inside a PagerView page, and on iOS an RN <Modal> presented from a pager page is rejected
  // by UIKit — "Presenting view controller <RCTFabricModalHostViewController> from detached view
  // controller" — so the sheet was created and silently never shown. Verified from the device log while
  // tapping a word. Android was unaffected (its Modals are plain views), which is why this looked like a
  // platform-specific mystery. `selectedVerse` above is the proof of the working shape: that tooltip is
  // rendered here and presents fine.
  const [wordToDefine, setWordToDefine] = useState<{ word: string; verseNumber: number } | null>(
    null
  );
  const [wordDefinitionVisible, setWordDefinitionVisible] = useState(false);

  // FAB visibility state and handlers
  const {
    visible: fabVisible,
    handleScroll,
    handleTap,
  } = useFABVisibility({
    initialVisible: true,
  });

  // Fetch topic data for header display
  const bibleVersion = 'NASB1995';
  const {
    data: topicData,
    isLoading: isTopicLoading,
    error: topicError,
  } = useTopicById(activeTopicId, bibleVersion);

  // Calculate navigation state using the hook with global topics array
  // With circular navigation, prevTopic and nextTopic are always available when topics exist
  const { nextTopic, prevTopic } = useTopicNavigation(activeTopicId, allTopics);

  // Save reading position to AsyncStorage for app launch continuity
  // Save whenever topicId, category, tab, or view changes
  // biome-ignore lint/correctness/useExhaustiveDependencies: savePosition is a stable function
  useEffect(() => {
    savePosition({
      type: 'topic',
      topicId: activeTopicId,
      topicCategory: currentTopicCategory,
      activeTab,
      activeView,
    });
  }, [activeTopicId, currentTopicCategory, activeTab, activeView]);

  // Handle back navigation
  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  };

  // Handle chapter selection from modal (redirect to Bible)
  const handleSelectChapter = (bookId: number, chapter: number) => {
    setIsNavigationModalOpen(false);
    // Always default to Bible text view when navigating to Bible
    setActiveView('bible');
    router.push(`/bible/${bookId}/${chapter}`);
  };

  // Handle topic selection from modal (navigate to different topic)
  const handleSelectTopic = (newTopicId: string, _newCategory: TopicCategory) => {
    setIsNavigationModalOpen(false);
    // Always default to Bible text view when switching topics via modal
    setActiveView('bible');
    setActiveTopicId(newTopicId);
    // URL will catch up via debounce
  };

  // Handle tab change. The state update is wrapped in a transition so the
  // heavy markdown re-render doesn't block the tap; the actual visible
  // swap happens on the UI thread via activeTabProgress.
  const handleTabChange = (tab: ContentTabType) => {
    if (tab === activeTab) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    activeTabProgress.value = tab;
    startTabTransition(() => {
      setActiveTab(tab);
    });
  };

  // Handle view mode change (Bible references vs Explanations).
  // Drives the visual swap (toggle pill + content containers + tabs row)
  // on the UI thread via toggleProgress, then defers the React state
  // catch-up via a transition. Mirror of the Bible chapter screen.
  const handleViewChange = (view: ViewMode) => {
    if (view === activeView) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    toggleProgress.value = withTiming(view === 'bible' ? 0 : 1, {
      duration: 250,
      easing: Easing.out(Easing.cubic),
    });
    startViewTransition(() => {
      setActiveView(view);
    });
  };

  /**
   * Handle topic change from SimpleTopicPager swipe
   * Updates local state immediately to prevent flash
   * V3: No imperative pager ref calls - just state updates
   */
  const handleTopicChange = useCallback((newTopicId: string) => {
    setActiveTopicId(newTopicId);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  }, []);

  /**
   * Handle previous topic navigation via FAB button
   * V3: Direct state update only - no imperative pagerRef calls
   * With circular navigation, prevTopic is always available - no error case needed
   */
  const handlePrevious = () => {
    if (!prevTopic) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setActiveTopicId(prevTopic.topic_id);
  };

  /**
   * Handle next topic navigation via FAB button
   * V3: Direct state update only - no imperative pagerRef calls
   * With circular navigation, nextTopic is always available - no error case needed
   */
  const handleNext = () => {
    if (!nextTopic) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setActiveTopicId(nextTopic.topic_id);
  };

  /**
   * Handle share topic
   * Wrapped in useCallback for stable reference in renderTopicPage dependency array
   */
  const handleShare = useCallback(async () => {
    // Extract topic from topicData
    const currentTopic =
      topicData?.topic && typeof topicData.topic === 'object' && 'name' in topicData.topic
        ? (topicData.topic as { name: string; topic_id: string; category: string })
        : null;

    if (!currentTopic) return;

    try {
      // Trigger haptic feedback for share action
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

      const url = generateTopicShareUrl(currentTopicCategory, currentTopic.name);
      const title = t('sharing.topic.title', { topic: currentTopic.name });
      const message = t('sharing.topic.body', { topic: currentTopic.name, url });

      const result = await Share.share({
        title,
        message,
        url,
      });

      if (result.action === Share.sharedAction) {
        // Track analytics: TOPIC_SHARED event on successful share
        const topicSlug = generateTopicSlug(currentTopic.name);
        analytics.track(AnalyticsEvent.TOPIC_SHARED, {
          category: currentTopicCategory,
          topicSlug,
        });
      }
    } catch (error) {
      console.error('Share failed:', error);
      // Show error alert
      Alert.alert('Share Failed', 'Unable to share this topic. Please try again.');
      // Trigger error haptic feedback
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    }
  }, [topicData, currentTopicCategory]);

  /**
   * Handle verse press from TopicText component
   * Wrapped in useCallback for stable reference in renderTopicPage dependency array
   */
  const handleVersePress = useCallback((verseData: VersePress) => {
    setSelectedVerse(verseData);
    setTooltipVisible(true);
  }, []);

  /**
   * A word asked for from anywhere inside the pager (TopicText, native markdown, or either split-view
   * panel). Stable reference so `renderTopicPage` does not rebuild its pages on every render.
   */
  const handleWordDefine = useCallback((word: string, verseNumber: number) => {
    setWordToDefine({ word, verseNumber });
    setWordDefinitionVisible(true);
  }, []);

  const handleWordDefinitionClose = useCallback(() => {
    setWordDefinitionVisible(false);
    setWordToDefine(null);
  }, []);

  const handleWordDefinitionCopy = useCallback(() => {
    showToast('Copied to clipboard');
  }, [showToast]);

  /**
   * Handle tooltip close
   */
  const handleTooltipClose = () => {
    setTooltipVisible(false);
    // Clear selected verse after animation completes
    setTimeout(() => setSelectedVerse(null), 300);
  };

  /**
   * Handle copy action from tooltip - show toast notification
   */
  const handleCopy = () => {
    showToast('Verse copied to clipboard');
  };

  /**
   * Render topic page content for SimpleTopicPager
   *
   * This is passed to SimpleTopicPager.renderTopicPage prop.
   * Similar to the Bible screen's renderChapterPage callback.
   */
  // Mirror of Bible's renderChapterPage: activeTab/activeView are real
  // deps so the 3 TopicPage instances see fresh values on each tap and
  // their pointerEvents stay in sync. The earlier stability fix (refs +
  // stripped deps) was needed when the maxHeight-collapse layout
  // caused 700ms+ re-renders per tap; with the absolute-overlap refactor
  // and memoised markdown JSX, the re-render is cheap enough to take
  // the hit. Without this, pointerEvents stays stale and the byline
  // FlatList isn't scrollable after a tab switch.
  const renderTopicPage = useCallback(
    (pageTopicId: string) => {
      return (
        <TopicPage
          topicId={pageTopicId}
          activeTab={activeTab}
          activeView={activeView}
          toggleProgress={toggleProgress}
          activeTabProgress={activeTabProgress}
          onScroll={handleScroll}
          onTap={handleTap}
          onShare={handleShare}
          onVersePress={handleVersePress}
          onWordDefine={handleWordDefine}
          isPreloading={pageTopicId !== deferredActiveTopicId}
        />
      );
    },
    [
      activeTab,
      activeView,
      toggleProgress,
      activeTabProgress,
      handleScroll,
      handleTap,
      handleShare,
      handleVersePress,
      deferredActiveTopicId,
    ]
  );

  // Type guard for topic
  const topic =
    topicData?.topic && typeof topicData.topic === 'object' && 'name' in topicData.topic
      ? (topicData.topic as {
          name: string;
          description?: string;
          topic_id: string;
          category: string;
        })
      : null;

  // Show skeleton loader ONLY on initial mount
  const isInitialLoad = isTopicLoading && !topicData;
  if (isInitialLoad) {
    return (
      <View style={styles.container}>
        <LightStatusBar />
        <TopicHeader
          topicName="Loading..."
          activeView={activeView}
          toggleProgress={toggleProgress}
          onNavigationPress={() => {}}
          onViewChange={handleViewChange}
          onMenuPress={() => {}}
        />
        <SkeletonLoader />
      </View>
    );
  }

  // Error state
  if ((topicError || !topicData) && !isTopicLoading) {
    return (
      <View style={styles.container}>
        <LightStatusBar />
        <TopicHeader
          topicName="Error"
          activeView={activeView}
          toggleProgress={toggleProgress}
          onNavigationPress={() => {}}
          onViewChange={handleViewChange}
          onMenuPress={() => {}}
        />
        <View style={styles.errorContainer}>
          <Text style={styles.errorText}>Failed to load topic</Text>
          <Pressable onPress={handleBack} style={styles.errorButton}>
            <Text style={styles.errorButtonText}>Go Back</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <LightStatusBar />
      {/* Split View Layout for Landscape/Tablet */}
      {useSplitView ? (
        <SplitView
          splitRatio={splitRatio}
          onSplitRatioChange={setSplitRatio}
          viewMode={splitViewMode}
          onViewModeChange={setSplitViewMode}
          edgeTabsVisible={fabVisible}
          leftContent={
            <TopicContentPanel
              topicId={activeTopicId}
              topicName={currentTopicName || topic?.name || ''}
              topicDescription={topic?.description}
              onHeaderPress={() => setIsNavigationModalOpen(true)}
              onShare={handleShare}
              onNavigatePrev={handlePrevious}
              onNavigateNext={handleNext}
              hasPrevTopic={true}
              hasNextTopic={true}
              onScroll={handleScroll}
              onTap={handleTap}
              onVersePress={handleVersePress}
              onWordDefine={handleWordDefine}
              visible={fabVisible}
            />
          }
          rightContent={
            <TopicExplanationsPanel
              topicId={activeTopicId}
              topicName={currentTopicName || topic?.name || ''}
              activeTab={activeTab}
              onTabChange={handleTabChange}
              isTabPending={isTabPending}
              onMenuPress={() => setIsMenuOpen(true)}
              onWordDefine={handleWordDefine}
            />
          }
        />
      ) : (
        /* Standard Portrait/Phone Layout */
        <>
          {/* Header */}
          <TopicHeader
            topicName={currentTopicName || topic?.name || ''}
            activeView={activeView}
            toggleProgress={toggleProgress}
            onNavigationPress={() => setIsNavigationModalOpen(true)}
            navigationModalVisible={isNavigationModalOpen}
            onViewChange={handleViewChange}
            onMenuPress={() => setIsMenuOpen(true)}
          />

          {/* Content Tabs — wrapper's height + opacity driven by
              toggleProgress on the UI thread so the row appears /
              disappears the same frame as the Bible/Insight tap. */}
          <Animated.View
            testID="content-tabs-wrapper"
            style={[styles.tabsWrapper, tabsWrapperStyle]}
            pointerEvents={activeView === 'explanations' ? 'auto' : 'none'}
          >
            <ChapterContentTabs
              activeTab={activeTab}
              activeTabProgress={activeTabProgress}
              onTabChange={handleTabChange}
              showDetailed
            />
          </Animated.View>

          {/* SimpleTopicPager — V3 3-page window with global circular
              navigation. View swaps + inner-tab swaps are both driven by
              sharedValues on the UI thread (toggleProgress +
              activeTabProgress in TopicPage), so no skeleton overlay is
              needed during transitions. */}
          <SimpleTopicPager
            topicId={deferredActiveTopicId}
            sortedTopics={allTopics}
            onTopicChange={handleTopicChange}
            renderTopicPage={renderTopicPage}
          />

          {/* Floating Action Buttons for Topic Navigation - Always enabled with circular navigation */}
          <FloatingActionButtons
            onPrevious={handlePrevious}
            onNext={handleNext}
            showPrevious={true}
            showNext={true}
            visible={fabVisible}
          />

          {/* Hamburger Menu */}
          <HamburgerMenu visible={isMenuOpen} onClose={() => setIsMenuOpen(false)} />
        </>
      )}

      {/* Navigation Modal - Consolidated outside conditional blocks */}
      {isNavigationModalOpen && (
        <BibleNavigationModal
          visible={isNavigationModalOpen}
          currentBookId={1} // Default to Genesis
          currentChapter={1}
          initialTab="TOPICS"
          initialTopicCategory={currentTopicCategory}
          onClose={() => setIsNavigationModalOpen(false)}
          onSelectChapter={handleSelectChapter}
          onSelectTopic={handleSelectTopic}
        />
      )}

      {/* Topic Verse Tooltip - Handled at screen level for proper positioning */}
      {selectedVerse && (
        <TopicVerseTooltip
          verseNumber={selectedVerse.verseNumber}
          bookId={selectedVerse.bookId}
          chapterNumber={selectedVerse.chapterNumber}
          bookName={selectedVerse.bookName}
          verseText={selectedVerse.verseText}
          visible={tooltipVisible}
          onClose={handleTooltipClose}
          onCopy={handleCopy}
          isLoggedIn={isLoggedIn}
          useModal={!useSplitView}
        />
      )}

      {/* Word definition — rendered at the SCREEN root so its Modal has an attached view controller. */}
      {wordToDefine && (
        <WordDefinitionTooltip
          visible={wordDefinitionVisible}
          word={wordToDefine.word}
          bookName={currentTopicName || topic?.name || ''}
          chapterNumber={0}
          verseNumber={wordToDefine.verseNumber}
          onClose={handleWordDefinitionClose}
          onCopy={handleWordDefinitionCopy}
        />
      )}
    </View>
  );
}

/**
 * Topic Header Component
 *
 * Fixed header with topic title and action icons
 * - Topic text (clickable to open topic selector)
 * - Bible view icon (shows Bible references mode)
 * - Explanations view icon (shows AI explanations mode)
 * - Offline indicator (shows when offline)
 * - Hamburger menu icon (opens menu)
 *
 * Identical to ChapterHeader but for topics
 */
interface TopicHeaderProps {
  topicName: string;
  activeView: ViewMode;
  /**
   * Shared visual progress (0 = Bible, 1 = Insight). Owned by the screen
   * and shared with TopicPage so the toggle pill and content opacity
   * flip on the UI thread in the same frame as the tap.
   */
  toggleProgress: SharedValue<number>;
  onNavigationPress: () => void;
  onViewChange: (view: ViewMode) => void;
  onMenuPress: () => void;
  navigationModalVisible?: boolean;
}

function TopicHeader({
  topicName,
  activeView,
  toggleProgress,
  onNavigationPress,
  onViewChange,
  onMenuPress,
  navigationModalVisible,
}: TopicHeaderProps) {
  // Get theme directly inside TopicHeader (no props drilling)
  const { colors, mode } = useTheme();
  const headerSpecs = getHeaderSpecs(mode);
  const styles = useMemo(() => createHeaderStyles(headerSpecs, colors), [headerSpecs, colors]);
  const insets = useSafeAreaInsets();

  const [bibleButtonWidth, setBibleButtonWidth] = useState(0);
  const [insightButtonWidth, setInsightButtonWidth] = useState(0);

  // Measure individual button widths
  const handleBibleLayout = (event: LayoutChangeEvent) => {
    const { width } = event.nativeEvent.layout;
    setBibleButtonWidth(width);
  };

  const handleInsightLayout = (event: LayoutChangeEvent) => {
    const { width } = event.nativeEvent.layout;
    setInsightButtonWidth(width);
  };

  // Indicator pill animation — runs entirely on the UI thread via the
  // shared toggleProgress. The screen-level handler updates the value
  // synchronously on tap, so the pill slides in the same frame.
  const indicatorAnimatedStyle = useAnimatedStyle(() => {
    'worklet';
    const translateX = toggleProgress.value * Math.max(0, bibleButtonWidth + 4);
    const width = bibleButtonWidth + toggleProgress.value * (insightButtonWidth - bibleButtonWidth);
    return {
      transform: [{ translateX }],
      width: Math.max(0, width),
    };
  }, [bibleButtonWidth, insightButtonWidth]);

  // Animated text colors — flip on the UI thread alongside the pill.
  const inactiveColor = headerSpecs.titleColor;
  const activeColor = colors.black;
  const bibleTextStyle = useAnimatedStyle(() => {
    'worklet';
    return {
      color: interpolateColor(toggleProgress.value, [0, 1], [activeColor, inactiveColor]),
    };
  });
  const insightTextStyle = useAnimatedStyle(() => {
    'worklet';
    return {
      color: interpolateColor(toggleProgress.value, [0, 1], [inactiveColor, activeColor]),
    };
  });

  /**
   * Safe navigation press handler to prevent double-triggering
   */
  const handleNavigationPress = () => {
    if (!navigationModalVisible) {
      onNavigationPress();
    }
  };

  return (
    <View style={[styles.header, { paddingTop: insets.top + spacing.md }]} testID="topic-header">
      {/* Topic Title Button (clickable to open navigation) */}
      <Pressable
        onPress={handleNavigationPress}
        style={styles.topicButton}
        accessibilityLabel={`Select topic, currently ${topicName}`}
        accessibilityRole="button"
        accessibilityHint="Opens topic navigation menu"
        testID="topic-selector-button"
      >
        <View style={styles.topicButtonContent}>
          <Text
            style={styles.headerTitle}
            numberOfLines={1}
            maxFontSizeMultiplier={headerSpecs.maxFontScale}
          >
            {topicName}
          </Text>
          <Ionicons name="chevron-down" size={16} color={headerSpecs.titleColor} />
        </View>
      </Pressable>

      {/* Action Icons */}
      <View style={styles.headerActions}>
        {/* Bible/Insight Toggle (pill-style matching Bible page). The
            pill + text colors are driven by toggleProgress on the UI
            thread; the screen-level handleViewChange updates the value
            synchronously on tap so the animation runs the same frame. */}
        <View style={styles.toggleContainer}>
          <Animated.View style={[styles.toggleIndicator, indicatorAnimatedStyle]} />
          <Pressable
            onPress={() => onViewChange('bible')}
            style={styles.toggleButton}
            onLayout={handleBibleLayout}
            accessibilityLabel="Bible reading view"
            accessibilityRole="button"
            accessibilityState={{ selected: activeView === 'bible' }}
            testID="bible-view-toggle"
          >
            <Animated.Text
              style={[styles.toggleText, bibleTextStyle]}
              numberOfLines={1}
              maxFontSizeMultiplier={headerSpecs.maxFontScale}
            >
              Bible
            </Animated.Text>
          </Pressable>
          <Pressable
            onPress={() => onViewChange('explanations')}
            style={styles.toggleButton}
            onLayout={handleInsightLayout}
            accessibilityLabel="Insight view"
            accessibilityRole="button"
            accessibilityState={{ selected: activeView === 'explanations' }}
            testID="insight-view-toggle"
          >
            <Animated.Text
              style={[styles.toggleText, insightTextStyle]}
              numberOfLines={1}
              maxFontSizeMultiplier={headerSpecs.maxFontScale}
            >
              Insight
            </Animated.Text>
          </Pressable>
        </View>

        {/* Offline Indicator */}
        <OfflineIndicator />

        {/* Hamburger Menu Icon */}
        <Pressable
          onPress={onMenuPress}
          style={styles.iconButton}
          accessibilityLabel="Open menu"
          accessibilityRole="button"
          testID="hamburger-menu-button"
        >
          <Ionicons name="menu" size={headerSpecs.iconSize} color={headerSpecs.iconColor} />
        </Pressable>
      </View>
    </View>
  );
}

/**
 * Creates styles for TopicHeader component
 */
const createHeaderStyles = (
  headerSpecs: ReturnType<typeof getHeaderSpecs>,
  themeColors: ReturnType<typeof import('@/theme/tokens').getColors>
) =>
  StyleSheet.create({
    header: {
      minHeight: headerSpecs.height,
      backgroundColor: headerSpecs.backgroundColor,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: headerSpecs.padding,
      paddingBottom: spacing.md,
    },
    topicButton: {
      flexShrink: 1,
      marginRight: spacing.sm,
      padding: spacing.xs,
    },
    topicButtonContent: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    headerTitle: {
      fontSize: headerSpecs.titleFontSize,
      fontWeight: headerSpecs.titleFontWeight,
      color: headerSpecs.titleColor,
      maxWidth: '90%',
    },
    headerActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.lg,
    },
    toggleContainer: {
      backgroundColor: '#323232',
      borderRadius: 100,
      padding: 4,
      flexDirection: 'row',
      gap: 4,
      position: 'relative',
    },
    toggleIndicator: {
      position: 'absolute',
      height: 28,
      backgroundColor: themeColors.gold,
      borderRadius: 100,
      top: 4,
      left: 4,
    },
    toggleButton: {
      paddingHorizontal: 10,
      paddingVertical: 2,
      borderRadius: 100,
      minHeight: 28,
      justifyContent: 'center',
      alignItems: 'center',
      backgroundColor: 'transparent',
      zIndex: 1,
    },
    toggleButtonActive: {
      backgroundColor: 'transparent',
    },
    toggleText: {
      fontSize: 14,
      color: headerSpecs.titleColor,
      fontWeight: '400',
    },
    toggleTextActive: {
      color: themeColors.black,
    },
    iconButton: {
      padding: spacing.xs,
      justifyContent: 'center',
      alignItems: 'center',
    },
  });

/**
 * Creates all styles for TopicDetailScreen component
 */
const createStyles = (colors: ReturnType<typeof getColors>) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    pagerWrapper: {
      flex: 1,
      position: 'relative',
    },
    // overflow:hidden so the maxHeight animation clips the tabs row
    // when collapsing/expanding.
    tabsWrapper: {
      overflow: 'hidden',
    },
    transitionSkeleton: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: colors.background,
    },
    errorContainer: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: spacing.xxl,
    },
    errorText: {
      fontSize: fontSizes.heading2,
      color: colors.textSecondary,
      marginBottom: spacing.xl,
    },
    errorButton: {
      backgroundColor: colors.gold,
      paddingHorizontal: spacing.xl,
      paddingVertical: spacing.md,
      borderRadius: 8,
    },
    errorButtonText: {
      fontSize: fontSizes.body,
      fontWeight: fontWeights.medium,
      color: colors.onGold,
    },
  });
