/**
 * Bible Chapter Screen
 *
 * Main reading interface for a Bible chapter. Displays chapter content with
 * multiple reading modes (Summary, By Line, Detailed), saves reading position,
 * and provides navigation controls.
 *
 * Route: /bible/[bookId]/[chapterNumber]
 * Example: /bible/1/1 (Genesis 1)
 *
 * Architecture (V3 Rewrite):
 * - UI Layer: SimpleChapterPager renders pages, ChapterHeader displays text from props
 * - State Layer: useChapterState hook holds single source of truth
 * - Logic Layer: useChapterNavigation calculates next/prev chapters
 *
 * @see Spec: agent-os/specs/2026-02-01-chapter-header-slide-sync-v3/spec.md
 */

import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import * as ScreenOrientation from 'expo-screen-orientation';
import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from 'react';
import { useTranslation } from 'react-i18next';
import type { LayoutChangeEvent } from 'react-native';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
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
import { BibleContentPanel } from '@/components/bible/BibleContentPanel';
import { BibleExplanationsPanel } from '@/components/bible/BibleExplanationsPanel';
import { BibleNavigationModal } from '@/components/bible/BibleNavigationModal';
import { ChapterContentTabs } from '@/components/bible/ChapterContentTabs';
import { ChapterPage } from '@/components/bible/ChapterPage';
import { FloatingActionButtons } from '@/components/bible/FloatingActionButtons';
import {
  GestureChapterPager,
  type GestureChapterPagerRef,
} from '@/components/bible/GestureChapterPager';
import { HamburgerMenu } from '@/components/bible/HamburgerMenu';
import { OfflineIndicator } from '@/components/bible/OfflineIndicator';
import { ProgressBar } from '@/components/bible/ProgressBar';
import { SimpleChapterPager } from '@/components/bible/SimpleChapterPager';
import { SkeletonLoader } from '@/components/bible/SkeletonLoader';
import { bookHasVisuals } from '@/components/bible/VisualsPanel';
import { ScriptureAudioButton } from '@/components/bible-brain/ScriptureAudioButton';
import { OfflineContentUnavailable } from '@/components/offline/OfflineContentUnavailable';
import { PlanBar } from '@/components/reading-plans/plan-bar';
import { PageStatusBar } from '@/components/reading-plans/ui';
import { Icon } from '@/components/ui/Icon';
import { SplitView } from '@/components/ui/SplitView';
import { tabCoverage, useSwitcherSlide } from '@/components/ui/SwitcherSlide';
import { Tappable } from '@/components/ui/Tappable';
import { useAuth } from '@/contexts/AuthContext';
import { BibleInteractionProvider } from '@/contexts/BibleInteractionContext';
import { useOfflineContext } from '@/contexts/OfflineContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useToast } from '@/contexts/ToastContext';
import {
  useActiveTab,
  useActiveView,
  useBookProgress,
  useChapterReadingDuration,
  useChapterState,
  useLastReadPosition,
  useViewModeDuration,
} from '@/hooks/bible';
import { useChapterNavigation } from '@/hooks/bible/use-chapter-navigation';
import { useFABVisibility } from '@/hooks/bible/use-fab-visibility';
import { useGesturePager } from '@/hooks/bible/use-gesture-pager';
import { useOfflineStatus } from '@/hooks/bible/use-offline-status';
import { type ReaderPane, useRatingPrompt } from '@/hooks/bible/use-rating-prompt';
import { useRecentBooks } from '@/hooks/bible/use-recent-books';
import { passageHere, usePlanReading } from '@/hooks/reading-plans/use-plan-reading';
import { useBibleVersion } from '@/hooks/use-bible-version';
import { useDeviceInfo } from '@/hooks/use-device-info';
import { usePageMargin } from '@/hooks/use-page-margin';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { AnalyticsEvent, analytics } from '@/lib/analytics';
import { useChapterInView } from '@/lib/analytics/app-timings';
import { recordChapterRead } from '@/lib/badges/activity';
import { useJesusDrawerReturn } from '@/lib/jesus/drawer-return';
import { perfAdd } from '@/lib/perf';
import { useRatingPromptBlocker } from '@/lib/rating-prompt/blockers';
import {
  useBibleChapter,
  usePrefetchNextChapter,
  usePrefetchPreviousChapter,
  useSaveLastRead,
} from '@/src/api';
import {
  fontSizes,
  fontWeights,
  getHeaderSpecs,
  iconSpecs,
  interaction,
  lineHeights,
  pillSpecs,
  spacing,
  typography,
} from '@/theme/tokens';
import { isContentTabType } from '@/types/bible';

/**
 * Minimum gap between chapter-change haptics, in ms.
 *
 * Raised from 400ms because the operator reported the buzz coinciding with a visible
 * stall during fast swiping — the screen pausing, then the haptic, then the header
 * catching up, then swiping possible again. `Haptics.impactAsync` is a native call on
 * the JS thread, so during a run it lands in the middle of exactly the work that must
 * not be interrupted. 900ms is longer than the gap between flicks in a run, so a run
 * buzzes once at most, while a single deliberate swipe still always buzzes.
 */
const CHAPTER_HAPTIC_MIN_GAP_MS = 900;

/** How long the reader must settle before the position is persisted, in ms. */
const SAVE_LAST_READ_DEBOUNCE_MS = 900;

const THROUGH_CHAPTER_END = 999;

/**
 * View mode type for Bible reading interface
 */
type ViewMode = 'bible' | 'explanations';

/**
 * Chapter Screen Component
 *
 * Handles:
 * - Loading chapter content from API
 * - Displaying chapter with active reading mode
 * - Saving reading position on mount
 * - Redirecting invalid bookId/chapter to Genesis 1
 * - Tab content loading with crossfade transitions
 * - Background prefetching for inactive tabs
 * - Chapter navigation via floating buttons
 * - Chapter navigation via swipe (SimpleChapterPager - V3)
 * - Linear navigation at Bible boundaries (no circular wrap in MVP)
 * - Progress bar display
 * - Hamburger menu
 * - Offline indicator
 * - View mode switching (Bible vs Explanations)
 * - Analytics tracking for CHAPTER_VIEWED
 * - Chapter reading duration tracking
 */
export default function ChapterScreen() {
  // V3 State Layer: Single source of truth for chapter navigation
  const {
    bookId,
    chapterNumber,
    bookName,
    navigateToChapter,
    booksMetadata,
    totalChapters,
    chapterCount,
  } = useChapterState();

  // Defer the chapter passed to the pager so its expensive remount + ChapterPage layout
  // runs at lower React priority. The header reads the urgent value and updates within
  // one fast commit; the pager catches up in a background render. The user doesn't see
  // the pager lag because the native swipe animation already moved it to the next
  // chapter's content before navFire ever fired.
  const deferredBookId = useDeferredValue(bookId);
  const deferredChapterNumber = useDeferredValue(chapterNumber);

  // Extract verse/tab params (not managed by useChapterState)
  const params = useLocalSearchParams<{
    verse?: string;
    endVerse?: string;
    tab?: string;
    src?: string;
    /** "1" when the verse came from a typed search reference: mark, no tooltip. */
    mark?: string;
    plan?: string;
    day?: string;
    seg?: string;
  }>();
  const { t } = useTranslation();
  const { showToast } = useToast();
  const reportPlanFailure = useCallback(
    (messageKey: string) => showToast(t(messageKey), { kind: 'error' }),
    [showToast, t]
  );
  const planReading = usePlanReading(params, reportPlanFailure);
  // Unlike `inPlan`, which turns false when the run is refused, it never changes under the reader
  const linkedToPlan = !!params.plan;
  const planHere = passageHere(planReading.segment, bookId, chapterNumber);
  const planMark = planHere?.mark ?? null;
  // A verse picked in Search. Kept here, not in the URL: the URL sync clears
  // ?verse= after a chapter jump, and the pager only follows
  // navigateExternally. It applies while the reader is on its chapter, and
  // `key` lets the same verse be asked for twice.
  const [searchTarget, setSearchTarget] = useState<{
    bookId: number;
    chapterNumber: number;
    verse: number;
    endVerse?: number;
    /** A typed reference: mark the verse, no Verse Insight (web #324). */
    mark?: boolean;
    key: number;
  } | null>(null);
  const searchTargetHere =
    searchTarget && searchTarget.bookId === bookId && searchTarget.chapterNumber === chapterNumber
      ? searchTarget
      : null;
  const routeTargetVerse = params.verse ? Number(params.verse) : searchTargetHere?.verse;
  const routeTargetEndVerse = params.endVerse
    ? Number(params.endVerse)
    : searchTargetHere?.endVerse;
  const targetVerse = planMark ? planMark.start : routeTargetVerse;
  const targetEndVerse = planMark ? (planMark.end ?? THROUGH_CHAPTER_END) : routeTargetEndVerse;
  const targetKey = planMark ? chapterNumber : params.verse ? undefined : searchTargetHere?.key;
  const markTargetVerse = planMark
    ? true
    : params.verse
      ? params.mark === '1' || linkedToPlan
      : !!searchTargetHere?.mark;
  // Leaving that chapter drops the target, so coming back doesn't jump again.
  useEffect(() => {
    if (searchTarget && !searchTargetHere) setSearchTarget(null);
  }, [searchTarget, searchTargetHere]);

  // Auth - get current user for saving reading progress
  const { user } = useAuth();

  // Theme
  const { colors, mode } = useTheme();
  const styles = createStyles(colors, mode);

  // Device info for split view detection
  const { useSplitView, splitRatio, setSplitRatio, splitViewMode, setSplitViewMode, foldLocked } =
    useDeviceInfo();
  // The wider side margin on a tablet-sized window, shared with the tabs under the header
  const pageMargin = usePageMargin();

  // Bible version for analytics
  const { bibleVersion } = useBibleVersion();

  // Offline status for error states
  const { isOffline } = useOfflineStatus();
  const { downloadBibleBook, isInitialized: isOfflineInitialized } = useOfflineContext();

  const handleDownloadThisBook = async () => {
    try {
      await downloadBibleBook(bibleVersion, bookId);
    } catch (err) {
      const isOfflineErr = (err as { code?: string } | undefined)?.code === 'OFFLINE';
      showToast(
        isOfflineErr ? "You're offline. Connect to the internet to download." : 'Download failed',
        { kind: 'error' }
      );
    }
  };

  const { useGesturePager: useGesturePagerArm } = useGesturePager();

  /**
   * Explicit "something other than the pager moved us" signal.
   *
   * The pager cannot be allowed to react to bookId/chapterNumber directly: the route lags
   * a swipe, so its own echoes look like external navigations and drag the reader
   * backwards. Inferring the difference — a dispatched-key set, then a time-bounded echo
   * window — got closer each time and never got it right, because a heuristic cannot know
   * something the screen already knows for certain.
   *
   * So the screen states it. This counter is bumped ONLY by the chapter picker, the
   * prev/next buttons and deep links; the pager watches the counter and ignores the
   * chapter props entirely. One writer, one reader, no guessing.
   */
  /**
   * Handle on the gesture pager, so the chapter buttons can ask IT to move.
   *
   * The buttons computed their target from the route's chapter, which lags — tapping faster
   * than the route commits aimed from a stale position and the pager then followed that
   * stale target backwards. Delegating keeps one source of position for taps and swipes.
   */
  const gesturePagerRef = useRef<GestureChapterPagerRef>(null);

  const [externalNav, setExternalNav] = useState<{
    seq: number;
    bookId: number;
    chapterNumber: number;
  } | null>(null);
  const navigateExternally = useCallback(
    (nextBookId: number, nextChapter: number) => {
      // The TARGET travels with the signal.
      //
      // A bare counter raced the props and produced the chapter-nav button bug: the pager
      // is given deferredBookId/deferredChapterNumber, which lag by design, while the
      // counter is urgent — so the pager woke up and read the chapter it was ALREADY on.
      // Measured: tapping Next moved the header to Genesis 2 while the page stayed on
      // Genesis 1, and a Prev tap from that stale position moved the page FORWARD.
      if (__DEV__) {
        // Paired with the pager's [VMNAV] lines: this is what the ROUTE was asked for, so a divergence
        // between the ask and what the pager renders is visible in one grep rather than deduced.
        console.log(
          `[VMNAV] request {"to":"${nextBookId}:${nextChapter}","from":"${bookId}:${chapterNumber}","deferred":"${deferredBookId}:${deferredChapterNumber}"}`
        );
      }
      setExternalNav((prev) => ({
        seq: (prev?.seq ?? 0) + 1,
        bookId: nextBookId,
        chapterNumber: nextChapter,
      }));
      navigateToChapter(nextBookId, nextChapter);
    },
    [navigateToChapter, bookId, chapterNumber, deferredBookId, deferredChapterNumber]
  );

  // Get active tab from persistence
  const { activeTab, setActiveTab } = useActiveTab();

  // Get active view from persistence
  const { activeView, setActiveView, isLoading: isViewLoading } = useActiveView();

  const handleSelectVerse = useCallback(
    (
      selectedBookId: number,
      chapterNum: number,
      verse: number,
      endVerse?: number,
      options?: { mark?: boolean }
    ) => {
      setIsNavigationModalOpen(false);
      setActiveView('bible');
      setSearchTarget({
        bookId: selectedBookId,
        chapterNumber: chapterNum,
        verse,
        endVerse,
        mark: options?.mark,
        key: Date.now(),
      });
      if (selectedBookId !== bookId || chapterNum !== chapterNumber) {
        navigateExternally(selectedBookId, chapterNum);
      }
    },
    [bookId, chapterNumber, navigateExternally, setActiveView]
  );

  // Transitions for view + tab switches. The actual state updates take
  // ~300-500ms of JS-thread reconciliation because the chapter tree is
  // heavy (markdown, highlight ranges, prewarmed insight subtree, etc).
  // Marking them as transitions lets React keep the old content visible
  // while the new tree reconciles in the background.
  const [isViewPending, startViewTransition] = useTransition();
  const [isTabPending, startTabTransition] = useTransition();

  // Visual progress of the Bible → Insight swap, driven on the UI thread
  // via Reanimated. 0 = Bible visible, 1 = Insight visible. Both the
  // toggle pill (in ChapterHeader) AND the content container opacities
  // (in ChapterPage) read this sharedValue via useAnimatedStyle, so a tap
  // flips the entire UI on the UI thread without waiting for React
  // reconciliation. The activeView React state still updates via
  // startViewTransition so non-visual logic (pointerEvents, scroll
  // handlers, deep-link sync) stays consistent — but the user-visible
  // swap doesn't wait for it.
  const toggleProgress = useSharedValue(activeView === 'bible' ? 0 : 1);

  // Shared visual progress for the inner Summary / By Line / Study /
  // Visuals tab switch. Holds the active tab key (string) and is read
  // by ChapterPage's per-tab Animated.View wrappers via useAnimatedStyle.
  // Updated synchronously in handleTabChange so the swap is visible the
  // same frame as the tap (no React reconciliation in the critical path).
  const activeTabProgress = useSharedValue<typeof activeTab>(activeTab);

  // Sync activeTabProgress to activeTab for non-tap paths (deep links,
  // analytics-driven updates). Idempotent with the tap path.
  useEffect(() => {
    activeTabProgress.value = activeTab;
  }, [activeTab, activeTabProgress]);

  // Animated style for the ChapterContentTabs wrapper. The row collapses
  // to height 0 on the Bible side and expands to its natural height on
  // the Insight side, with the wrapper using overflow:hidden to clip the
  // tabs during the transition. Reads toggleProgress on the UI thread so
  // the row appears/disappears the same frame as the tap, matching the
  // content opacity swap.
  const tabsWrapperStyle = useAnimatedStyle(() => {
    'worklet';
    // OPACITY ONLY — `maxHeight` is set below from React state instead of interpolated here.
    //
    // maxHeight is a LAYOUT property. Interpolating it meant every frame of the 250ms cross-fade
    // resized this wrapper and therefore relayouted the whole pane beneath it. That is a large part of
    // why this toggle is the expensive interaction on the reader: p50 13.6ms with 107 of 119 frames
    // over the 8.3ms budget, against p50 8.4ms and 62/120 for a sub-tab switch, which does not resize
    // anything.
    //
    // Snapping the height and fading only the opacity keeps the animation the operator wants while
    // paying for exactly ONE relayout instead of ~30. Opacity is a compositing property, so the fade
    // itself costs no layout at all.
    return { opacity: toggleProgress.value };
  });

  /**
   * The tabs row's height, snapped rather than animated — see `tabsWrapperStyle`.
   *
   * Generous cap (the row is ~50-60dp); the inner content sets the real height and this only gates
   * the collapse.
   */
  const tabsMaxHeight = activeView === 'explanations' ? 120 : 0;

  // Track chapter reading duration (Time-Based Analytics)
  // Hook fires CHAPTER_READING_DURATION event on unmount with AppState awareness
  useChapterReadingDuration(bookId, chapterNumber, bibleVersion);

  // Track view mode duration (Time-Based Analytics)
  // Hook fires VIEW_MODE_DURATION event when view mode changes or on unmount
  useViewModeDuration(activeView, bookId, chapterNumber, bibleVersion);

  // Ensure deep-linked verse jumps use Bible view so scroll-to-verse can run, and that a passage
  // opens on its text when the reader was last on Insight
  // Only force on initial mount, not when user switches tabs manually
  const hasSetInitialView = useRef(false);
  const opensText =
    !isContentTabType(params.tab) && (!!targetVerse || linkedToPlan || params.tab === 'bible');
  useEffect(() => {
    if (opensText && !hasSetInitialView.current) {
      hasSetInitialView.current = true;
      // While the stored view is still being read it can turn out to be Insight
      if (activeView !== 'bible' || isViewLoading) {
        setActiveView('bible');
      }
    }
  }, [opensText, activeView, isViewLoading, setActiveView]);

  // Verse-of-the-day widget re-entry: when arriving from the widget on a
  // specific verse, record the dive-deeper event once. The existing
  // targetVerse flow scrolls to and highlights the verse.
  const hasTrackedWidgetOpen = useRef(false);
  useEffect(() => {
    if (params.src === 'widget' && targetVerse && !hasTrackedWidgetOpen.current) {
      hasTrackedWidgetOpen.current = true;
      analytics.track(AnalyticsEvent.WIDGET_OPENED_VERSE_DETAIL, {
        bookId,
        chapterNumber,
        verseNumber: targetVerse,
        source: 'widget',
      });
    }
  }, [params.src, targetVerse, bookId, chapterNumber]);

  // Orientation (MOBILE-1001 #2): the whole reader is landscape-capable, not
  // just the Visuals tab. Unlock once when the reader mounts and re-lock to
  // portrait only when leaving the reader entirely. Previously the Visuals tab
  // owned this and re-locked PORTRAIT_UP on unmount, so rotating to landscape
  // on the Bible/Summary/By Line tabs snapped back to portrait. Owning it at
  // the screen level also removes the per-tab lock/unlock churn that the PDF
  // share-on-resume crash (#5) reproduced from.
  useEffect(() => {
    ScreenOrientation.unlockAsync().catch(() => {});

    // MOBILE-1001 #5: on resume from background the reader could stick in a
    // stale layout (e.g. landscape-sized content rendered in portrait — see the
    // black dead-zone in the reported screenshot), which then crashed. Re-assert
    // the reader's orientation policy whenever the app returns to the foreground
    // so the layout reconciles to the device's current orientation instead of a
    // cached one.
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') {
        ScreenOrientation.unlockAsync().catch(() => {});
      }
    });

    return () => {
      sub.remove();
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {});
    };
  }, []);

  // Handle deep-linked insight tab parameter
  // When user opens a shared insight URL, navigate to that specific tab
  const hasSetInitialTab = useRef(false);
  useEffect(() => {
    const deeplinkTab = params.tab;
    if (deeplinkTab && !hasSetInitialTab.current) {
      hasSetInitialTab.current = true;
      // Use the centralized ContentTabType validator so every tab the
      // type union knows about (summary / byline / detailed / study /
      // visuals) is accepted from the URL.
      if (isContentTabType(deeplinkTab)) {
        setActiveTab(deeplinkTab);
        // Force explanations view to show the insight tab
        if (activeView !== 'explanations') {
          setActiveView('explanations');
        }
      }
    }
  }, [params.tab, setActiveTab, activeView, setActiveView]);

  // Sync toggleProgress to activeView for non-tap paths (deep links,
  // modal-close-resets-to-bible, etc). The tap path drives toggleProgress
  // synchronously in handleViewChange and is idempotent here — withTiming
  // to the same target is a no-op.
  useEffect(() => {
    toggleProgress.value = withTiming(activeView === 'bible' ? 0 : 1, {
      duration: 250,
      easing: Easing.out(Easing.cubic),
    });
  }, [activeView, toggleProgress]);

  // Navigation modal state
  const [isNavigationModalOpen, setIsNavigationModalOpen] = useState(false);
  // Back from a Jesus page opened from the drawer's Jesus tab opens the drawer again
  useJesusDrawerReturn(setIsNavigationModalOpen);

  // Hamburger menu state
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  // FAB visibility state - manages auto-hide/show based on user interaction
  const {
    visible: fabVisible,
    handleScroll,
    handleTap,
    showButtons,
  } = useFABVisibility({
    initialVisible: true,
  });

  const { onReaderScroll, onChapterFitsScreen } = useRatingPrompt(bookId, chapterNumber);
  useRatingPromptBlocker(isNavigationModalOpen || isMenuOpen);
  const planPassageLast = !!planHere?.last;
  const { tickRead } = planReading;
  const handleReaderScroll = useCallback(
    (velocity: number, isAtBottom: boolean, pane?: ReaderPane) => {
      handleScroll(velocity, isAtBottom);
      onReaderScroll(isAtBottom, pane);
      if (isAtBottom && pane !== 'insight' && planPassageLast) tickRead();
      // Reaching the end of the Bible text counts the chapter toward the Whole Bible badge
      if (isAtBottom && pane !== 'insight') void recordChapterRead(bookId, chapterNumber);
    },
    [handleScroll, onReaderScroll, planPassageLast, tickRead, bookId, chapterNumber]
  );
  const handleChapterFitsScreen = useCallback(
    (fitsBookId: number, fitsChapter: number, fits: boolean) => {
      onChapterFitsScreen(fitsBookId, fitsChapter, fits);
      // A chapter short enough to fit on the screen has no end to scroll to: seeing it is reading it
      if (fits && fitsBookId === bookId && fitsChapter === chapterNumber) {
        void recordChapterRead(bookId, chapterNumber);
      }
      if (fits && planPassageLast && fitsBookId === bookId && fitsChapter === chapterNumber) {
        tickRead();
      }
    },
    [onChapterFitsScreen, planPassageLast, tickRead, bookId, chapterNumber]
  );
  const planPassageEndVerse = planHere?.endVerse ?? undefined;
  const [planBarHeight, setPlanBarHeight] = useState(0);
  // In plan reading the bar replaces the chapter arrows, so the verse button rests just above it
  const hasPlanBar = !!(planReading.bar && planHere);
  const planBar =
    planReading.bar && planHere ? (
      <PlanBar
        {...planReading.bar}
        onLayout={(event) => setPlanBarHeight(event.nativeEvent.layout.height)}
      />
    ) : null;

  // Calculate progress percentage
  const { progress } = useBookProgress(bookId, chapterNumber, totalChapters);

  // Fetch chapter data for loading state check. Reconnect-driven refetches
  // are handled globally — `app/_layout.tsx` bridges React Query's
  // `onlineManager` to NetInfo, and this query opts into
  // `refetchOnReconnect: 'always'` so the UI auto-recovers when the device
  // is back online.
  const {
    data: rawChapter,
    isLoading,
    isFetching,
    isError,
    isSuccess,
  } = useBibleChapter(bookId, chapterNumber, bibleVersion);
  // biome-ignore lint/suspicious/noExplicitAny: Hybrid online/offline data structure has varying properties not captured by generated types
  const chapter = rawChapter as any;

  useChapterInView(bookId, chapterNumber, {
    textOnScreen: useSplitView ? splitViewMode !== 'right-full' : activeView === 'bible',
    failed: (isError || isSuccess) && !chapter,
  });

  // Save reading position mutation (API)
  const { mutate: saveLastRead } = useSaveLastRead();

  // Save reading position to AsyncStorage for app launch continuity
  const { savePosition } = useLastReadPosition();

  // Track recently viewed books
  const { addRecentBook } = useRecentBooks();

  // Prefetch next/previous chapters in background (auto-fires via useEffect inside hooks)
  // Pass the real chapterCount (not the 50 fallback) so we don't 404 on the last
  // chapter of short books like Galatians 6 before metadata loads — VER-75.
  usePrefetchNextChapter(bookId, chapterNumber, chapterCount);
  usePrefetchPreviousChapter(bookId, chapterNumber);

  // Get navigation metadata using hook
  // V3: Linear navigation mode (no circular wrap)
  const { canGoNext, canGoPrevious, nextChapter, prevChapter } = useChapterNavigation(
    bookId,
    chapterNumber,
    booksMetadata
  );

  // Save reading position on mount and navigation (API) - only for authenticated users
  // biome-ignore lint/correctness/useExhaustiveDependencies: saveLastRead is a stable mutation function
  useEffect(() => {
    if (user?.id) {
      saveLastRead({
        user_id: user.id,
        book_id: bookId,
        chapter_number: chapterNumber,
      });
    }
  }, [bookId, chapterNumber, user?.id]);

  // Save reading position to AsyncStorage for app launch continuity
  // Save whenever bookId, chapter, tab, or view changes
  // biome-ignore lint/correctness/useExhaustiveDependencies: savePosition is a stable function
  useEffect(() => {
    savePosition({
      type: 'bible',
      bookId: bookId,
      chapterNumber: chapterNumber,
      activeTab,
      activeView,
    });
  }, [bookId, chapterNumber, activeTab, activeView]);

  // Track recently viewed book when chapter changes
  // biome-ignore lint/correctness/useExhaustiveDependencies: addRecentBook is a stable function
  useEffect(() => {
    // Only add to recent books when bookId changes (not on every chapter change within the same book)
    addRecentBook(bookId);
  }, [bookId]);

  // Track CHAPTER_VIEWED analytics event
  // Fires once per chapter navigation, not on re-renders
  useEffect(() => {
    // Only track when we have valid params
    if (bookId >= 1 && bookId <= 66 && chapterNumber >= 1) {
      analytics.track(AnalyticsEvent.CHAPTER_VIEWED, {
        bookId: bookId,
        chapterNumber: chapterNumber,
        bibleVersion,
      });
    }
  }, [bookId, chapterNumber, bibleVersion]);

  // Prefetch is now handled automatically by the hooks' internal useEffect
  // when bookId/chapterNumber change — no manual trigger needed.

  /**
   * Handle view mode change with haptic feedback.
   *
   * Drives the visual swap on the UI thread via `toggleProgress` — both
   * the toggle pill (in ChapterHeader) and the content container
   * opacities (in ChapterPage) read this sharedValue, so the UI flips
   * the same frame as the tap. React state catches up via transition.
   */
  const handleViewChange = useCallback(
    (view: ViewMode) => {
      if (view === activeView) return;
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      // UI-thread visual flip — happens this frame, no React work involved.
      toggleProgress.value = withTiming(view === 'bible' ? 0 : 1, {
        duration: 180,
        easing: Easing.out(Easing.cubic),
      });
      // Bridge to React for non-visual state (pointerEvents, scroll
      // handlers, deep-link sync). Wrapped in a transition so the heavy
      // reconciliation doesn't block the tap.
      startViewTransition(() => {
        setActiveView(view);
      });
    },
    [activeView, setActiveView, toggleProgress]
  );

  /**
   * Handle inner-tab change (Summary / By Line / Study / Visuals).
   *
   * Same pattern as handleViewChange: wrap the state update in a
   * transition so the heavy markdown/render reconciliation doesn't block
   * the tap, and use `isTabPending` to overlay a skeleton.
   */
  const handleTabChange = useCallback(
    (tab: typeof activeTab) => {
      if (tab === activeTab) return;
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      // UI-thread snap — the per-tab Animated.View wrappers in ChapterPage
      // read this sharedValue and flip opacity the same frame as the tap.
      activeTabProgress.value = tab;
      startTabTransition(() => {
        setActiveTab(tab);
      });
    },
    [activeTab, setActiveTab, activeTabProgress]
  );

  const lastChapterHapticRef = useRef(0);
  const saveLastReadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (saveLastReadTimerRef.current) clearTimeout(saveLastReadTimerRef.current);
    },
    []
  );

  /**
   * Handle page change from SimpleChapterPager (V3)
   *
   * Updates:
   * - Local state immediately (instant UI update)
   * - URL via debounced effect (silent background sync)
   * - Save last read position
   * - Trigger prefetch after 1s delay
   */
  // biome-ignore lint/correctness/useExhaustiveDependencies: saveLastRead is a stable mutation function
  const handlePageChange = useCallback(
    (newBookId: number, newChapterNumber: number) => {
      // Update state via hook (V3: single source of truth)
      navigateToChapter(newBookId, newChapterNumber);

      // Haptic feedback for chapter change.
      //
      // Coalesced during a fast run. Every chapter change used to fire a Medium
      // impact, so flicking through twenty chapters queued twenty vibrations — and
      // the operator reported the residual pause as feeling "in sync with the
      // haptic feedback". A single swipe is unchanged; only a rapid burst is
      // thinned.
      const now = Date.now();
      perfAdd('nav.chapterChange', 1);
      if (now - lastChapterHapticRef.current > CHAPTER_HAPTIC_MIN_GAP_MS) {
        lastChapterHapticRef.current = now;
        // Counted so "double haptic" can be attributed. If this fires once per
        // swipe then the second buzz is Android's selection haptic, not ours.
        perfAdd('haptic.chapterChange', 1);
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      }

      // Save reading position - only for authenticated users.
      //
      // Debounced, because this is a NETWORK WRITE and it was firing once per
      // chapter change: a twenty-chapter swipe run sent twenty requests, each with
      // mutation state changes that re-render the screen. Only the chapter the
      // reader actually stops on is worth persisting, so the write is deferred
      // until the swiping stops.
      if (user?.id) {
        if (saveLastReadTimerRef.current) clearTimeout(saveLastReadTimerRef.current);
        const userId = user.id;
        saveLastReadTimerRef.current = setTimeout(() => {
          saveLastReadTimerRef.current = null;
          saveLastRead({
            user_id: userId,
            book_id: newBookId,
            chapter_number: newChapterNumber,
          });
        }, SAVE_LAST_READ_DEBOUNCE_MS);
      }

      // Prefetch is handled automatically by the hooks' internal useEffect
    },
    [navigateToChapter, user?.id]
  );

  /**
   * Navigate to previous chapter
   *
   * V3 Linear mode: At Genesis 1, this does nothing (canGoPrevious is false)
   */
  const handlePrevious = useCallback(() => {
    // Reset FAB visibility timer so arrows stay visible during rapid navigation
    showButtons();

    // Haptic feedback for button press
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    // Ask the pager to step, so rapid taps advance from where it actually is rather than
    // from a route that has not caught up.
    if (useGesturePagerArm && gesturePagerRef.current) {
      gesturePagerRef.current.goPrevious();
      return;
    }
    if (!canGoPrevious || !prevChapter) return;
    navigateExternally(prevChapter.bookId, prevChapter.chapterNumber);
  }, [canGoPrevious, prevChapter, navigateExternally, showButtons, useGesturePagerArm]);

  /**
   * Navigate to next chapter
   *
   * V3 Linear mode: At Revelation 22, this does nothing (canGoNext is false)
   */
  const handleNext = useCallback(() => {
    // Reset FAB visibility timer so arrows stay visible during rapid navigation
    showButtons();

    // Haptic feedback for button press
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    if (useGesturePagerArm && gesturePagerRef.current) {
      gesturePagerRef.current.goNext();
      return;
    }
    if (!canGoNext || !nextChapter) return;
    navigateExternally(nextChapter.bookId, nextChapter.chapterNumber);
  }, [canGoNext, nextChapter, navigateExternally, showButtons, useGesturePagerArm]);

  const { onward } = planReading;
  const planBusy = !!planReading.bar?.busy;
  const passageGoesOn = !!planHere && !planHere.last;
  // A passage of several chapters is read through before its reading is done: pulling on from any
  // chapter but its last turns the page, and only the last one does what the bar does
  const planPull = useMemo(() => {
    if (!onward || !hasPlanBar || planBusy) return null;
    if (!passageGoesOn) return onward;
    return {
      label: t('reading_plans.bar.nextUp', { reading: `${bookName} ${chapterNumber + 1}` }),
      onPull: handleNext,
    };
  }, [onward, hasPlanBar, planBusy, passageGoesOn, t, bookName, chapterNumber, handleNext]);

  // Web keyboard shortcuts: arrow keys for chapter navigation, Escape to close modal
  useKeyboardShortcuts({
    onNextChapter: handleNext,
    onPrevChapter: handlePrevious,
    onEscape: () => setIsNavigationModalOpen(false),
  });

  /**
   * Render chapter page content for SimpleChapterPager
   *
   * This is passed to SimpleChapterPager.renderChapterPage prop
   */
  const renderChapterPage = useCallback(
    (pageBookId: number, pageChapterNumber: number) => {
      // Is this page the reader's actual destination? `bookId`/`chapterNumber`
      // are the URGENT values (set synchronously by navigateToChapter), so a
      // swipe's destination lights up the instant the swipe fires. Deep-link
      // scroll-to-verse must target the real destination only, so it stays
      // gated on this.
      const isUrgentCurrent = pageBookId === bookId && pageChapterNumber === chapterNumber;
      // Content-visibility, however, must also accept the DEFERRED value the
      // pager actually builds its 3-page window from (bookId/chapterNumber are
      // passed to SimpleChapterPager via useDeferredValue). Gating purely on the
      // urgent value broke DROPDOWN jumps: on a non-adjacent jump the urgent
      // target isn't in the pager's (still-deferred) window yet, so NO rendered
      // page matched `isCurrent` and all three showed the preloading skeleton
      // until a swipe forced a re-sync (the "stuck skeleton, swipe to reveal"
      // bug — regression from #328's useDeferredValue optimization, whose "the
      // native swipe already moved to the content" premise doesn't hold for a
      // programmatic jump that has no swipe animation). Accepting the deferred
      // value keeps the current chapter's content on screen during the brief
      // catch-up render instead of a skeleton; swipes are unaffected because
      // their destination still matches the urgent value immediately.
      const isCurrent =
        isUrgentCurrent ||
        (pageBookId === deferredBookId && pageChapterNumber === deferredChapterNumber);
      return (
        <ChapterPage
          bookId={pageBookId}
          chapterNumber={pageChapterNumber}
          activeTab={activeTab}
          activeView={activeView}
          toggleProgress={toggleProgress}
          activeTabProgress={activeTabProgress}
          onScroll={handleReaderScroll}
          onChapterFitsScreen={handleChapterFitsScreen}
          onTap={handleTap}
          isPreloading={!isCurrent}
          passageEndVerse={isUrgentCurrent ? planPassageEndVerse : undefined}
          onPassageEnd={tickRead}
          pullOn={
            linkedToPlan ? (isUrgentCurrent && activeView === 'bible' ? planPull : null) : undefined
          }
          targetVerse={isUrgentCurrent ? targetVerse : undefined}
          targetEndVerse={isUrgentCurrent ? targetEndVerse : undefined}
          targetKey={isUrgentCurrent ? targetKey : undefined}
          markTargetVerse={markTargetVerse}
          fabVisible={fabVisible}
          verseJumpBottomOffset={hasPlanBar ? spacing.xxl : undefined}
          onFABInteraction={showButtons}
        />
      );
    },
    [
      activeTab,
      activeView,
      toggleProgress,
      activeTabProgress,
      handleReaderScroll,
      handleChapterFitsScreen,
      handleTap,
      planPassageEndVerse,
      tickRead,
      linkedToPlan,
      planPull,
      bookId,
      chapterNumber,
      deferredBookId,
      deferredChapterNumber,
      targetVerse,
      targetEndVerse,
      targetKey,
      markTargetVerse,
      fabVisible,
      hasPlanBar,
      showButtons,
    ]
  );

  // Show skeleton loader while loading/fetching and no data is available.
  // `isFetching` covers refetches after react-query invalidation (e.g., after
  // coming back online), preventing a brief "Chapter not found" flash.
  if ((isLoading || isFetching || !isOfflineInitialized) && !chapter) {
    return (
      <View style={styles.container}>
        <PageStatusBar />
        <ChapterHeader
          bookName={bookName}
          chapterNumber={chapterNumber}
          activeView={activeView}
          toggleProgress={toggleProgress}
          onNavigationPress={() => setIsNavigationModalOpen(true)}
          navigationModalVisible={isNavigationModalOpen}
          onViewChange={handleViewChange}
          onMenuPress={() => setIsMenuOpen(true)}
          bibleVersion={bibleVersion}
        />
        <SkeletonLoader />
        <HamburgerMenu visible={isMenuOpen} onClose={() => setIsMenuOpen(false)} />
        <BibleNavigationModal
          visible={isNavigationModalOpen}
          onClose={() => setIsNavigationModalOpen(false)}
          currentBookId={bookId}
          currentChapter={chapterNumber}
          onSelectChapter={(selectedBookId, chapterNum) => {
            setIsNavigationModalOpen(false);
            setActiveView('bible');
            navigateExternally(selectedBookId, chapterNum);
          }}
          onSelectVerse={handleSelectVerse}
          onSelectTopic={(topicId, category) => {
            setIsNavigationModalOpen(false);
            setActiveView('bible');
            router.push({ pathname: '/topics/[topicId]', params: { topicId, category } });
          }}
        />
      </View>
    );
  }

  // Show error state with offline-aware messaging
  if (!chapter) {
    return (
      <View style={styles.container}>
        <PageStatusBar />
        <ChapterHeader
          bookName={bookName}
          chapterNumber={chapterNumber}
          activeView={activeView}
          toggleProgress={toggleProgress}
          onNavigationPress={() => setIsNavigationModalOpen(true)}
          navigationModalVisible={isNavigationModalOpen}
          onViewChange={handleViewChange}
          onMenuPress={() => setIsMenuOpen(true)}
          bibleVersion={bibleVersion}
        />
        {isOffline ? (
          <OfflineContentUnavailable
            contentType="chapter"
            onDownload={handleDownloadThisBook}
            downloadLabel={`Download ${bookName}`}
          />
        ) : (
          <View style={styles.errorContainer}>
            <Text style={styles.errorText}>Chapter not found</Text>
          </View>
        )}
        <HamburgerMenu visible={isMenuOpen} onClose={() => setIsMenuOpen(false)} />
        <BibleNavigationModal
          visible={isNavigationModalOpen}
          onClose={() => setIsNavigationModalOpen(false)}
          currentBookId={bookId}
          currentChapter={chapterNumber}
          onSelectChapter={(selectedBookId, chapterNum) => {
            setIsNavigationModalOpen(false);
            setActiveView('bible');
            navigateExternally(selectedBookId, chapterNum);
          }}
          onSelectVerse={handleSelectVerse}
          onSelectTopic={(topicId, category) => {
            setIsNavigationModalOpen(false);
            setActiveView('bible');
            router.push({ pathname: '/topics/[topicId]', params: { topicId, category } });
          }}
        />
      </View>
    );
  }

  return (
    <BibleInteractionProvider
      bookId={bookId}
      chapterNumber={chapterNumber}
      bookName={chapter.bookName}
    >
      <View style={styles.container}>
        <PageStatusBar />
        {/* Split View Layout for Landscape/Tablet */}
        {useSplitView ? (
          <>
            <SplitView
              splitRatio={splitRatio}
              onSplitRatioChange={setSplitRatio}
              lockedToFold={foldLocked}
              viewMode={splitViewMode}
              onViewModeChange={setSplitViewMode}
              edgeTabsVisible={fabVisible}
              leftContent={
                <BibleContentPanel
                  bookId={bookId}
                  chapterNumber={chapterNumber}
                  bookName={chapter.bookName}
                  totalChapters={totalChapters}
                  canGoPrevious={canGoPrevious}
                  canGoNext={canGoNext}
                  onHeaderPress={() => setIsNavigationModalOpen(true)}
                  onPageChange={handlePageChange}
                  onNavigatePrev={handlePrevious}
                  onNavigateNext={handleNext}
                  onScroll={handleReaderScroll}
                  onChapterFitsScreen={handleChapterFitsScreen}
                  onTap={handleTap}
                  passageEndVerse={planPassageEndVerse}
                  onPassageEnd={tickRead}
                  pullOn={linkedToPlan ? planPull : undefined}
                  showChapterButtons={!planReading.inPlan}
                  targetVerse={targetVerse}
                  targetEndVerse={targetEndVerse}
                  targetKey={targetKey}
                  markTargetVerse={markTargetVerse}
                  visible={fabVisible}
                />
              }
              rightContent={
                <BibleExplanationsPanel
                  bookId={bookId}
                  chapterNumber={chapterNumber}
                  bookName={chapter.bookName}
                  activeTab={activeTab}
                  onTabChange={handleTabChange}
                  isTabPending={isTabPending}
                  onMenuPress={() => setIsMenuOpen(true)}
                  onScroll={handleReaderScroll}
                  onTap={handleTap}
                  fabVisible={fabVisible}
                  onFABInteraction={showButtons}
                />
              }
            />
            {planBar}

            {/* Hamburger Menu */}
            <HamburgerMenu visible={isMenuOpen} onClose={() => setIsMenuOpen(false)} />
          </>
        ) : (
          <>
            {/* Fixed Header - V3: Receives bookName and chapterNumber from state */}
            <ChapterHeader
              bookName={bookName}
              chapterNumber={chapterNumber}
              activeView={activeView}
              toggleProgress={toggleProgress}
              onNavigationPress={() => {
                setIsNavigationModalOpen(true);
              }}
              navigationModalVisible={isNavigationModalOpen}
              onViewChange={handleViewChange}
              onMenuPress={() => {
                setIsMenuOpen(true);
              }}
              bibleVersion={bibleVersion}
              audioBookId={bookId}
            />

            {/* Content Tabs - Only visible in Explanations view. The
                Visuals tab is gated on the book having curated visuals
                (most books do — see @versemate/visuals registry). The
                wrapper's height + opacity are driven by toggleProgress
                on the UI thread so the row appears/disappears the same
                frame as the Bible/Insight tap — no waiting for React. */}
            <Animated.View
              testID="content-tabs-wrapper"
              style={[styles.tabsWrapper, { maxHeight: tabsMaxHeight }, tabsWrapperStyle]}
              pointerEvents={activeView === 'explanations' ? 'auto' : 'none'}
            >
              <ChapterContentTabs
                activeTab={activeTab}
                activeTabProgress={activeTabProgress}
                onTabChange={handleTabChange}
                sidePadding={pageMargin}
                showStudy
                showVisuals={bookHasVisuals(bookId)}
              />
            </Animated.View>

            {/* SimpleChapterPager - V3 3-page window with linear navigation.
                Uses deferred chapter so the heavy pager re-render (pages-array swap +
                ChapterPage commits) doesn't block the urgent header update commit.
                The wrapper exists so the transition skeleton overlay below can be
                absolutely positioned against the content area only — the toggle
                header + content tabs above stay visible and interactive. */}
            <View style={styles.pagerWrapper}>
              {useGesturePagerArm ? (
                /* Gesture-driven paging. Owns the horizontal offset as a shared
                   value, so a new flick interrupts the running settle instead of
                   being refused — the failure ViewPager2 could not be talked out
                   of. Off by default until measured against the path below. */
                <GestureChapterPager
                  ref={gesturePagerRef}
                  bookId={deferredBookId}
                  chapterNumber={deferredChapterNumber}
                  // LIVE route values, for the pager's initial position only. The screen remounts on
                  // navigation, so externalNav is null on mount and the seed is the only thing that
                  // decides where it opens — a deferred value there opens the previous chapter.
                  seedBookId={bookId}
                  seedChapterNumber={chapterNumber}
                  externalNav={externalNav}
                  bookName={bookName}
                  booksMetadata={booksMetadata}
                  onChapterChange={handlePageChange}
                  renderChapterPage={renderChapterPage}
                />
              ) : (
                <SimpleChapterPager
                  bookId={deferredBookId}
                  chapterNumber={deferredChapterNumber}
                  bookName={bookName}
                  booksMetadata={booksMetadata}
                  onChapterChange={handlePageChange}
                  renderChapterPage={renderChapterPage}
                />
              )}
              {/* Both view and inner-tab switches are now driven by
                  sharedValues on the UI thread (toggleProgress +
                  activeTabProgress in ChapterPage), so no skeleton
                  overlay is needed during transitions. */}
            </View>

            {planReading.inPlan ? null : (
              <FloatingActionButtons
                onPrevious={handlePrevious}
                onNext={handleNext}
                showPrevious={canGoPrevious}
                showNext={canGoNext}
                visible={fabVisible}
              />
            )}

            {/* Progress Bar */}
            <ProgressBar
              percentage={progress.percentage}
              extraBottomInset={planBar ? planBarHeight : 0}
              visible={fabVisible}
            />
            {planBar}

            {/* Hamburger Menu */}
            <HamburgerMenu visible={isMenuOpen} onClose={() => setIsMenuOpen(false)} />
          </>
        )}

        {/* Navigation Modal - Always mounted, visibility controlled by `visible` prop */}
        <BibleNavigationModal
          visible={isNavigationModalOpen}
          onClose={() => setIsNavigationModalOpen(false)}
          currentBookId={bookId}
          currentChapter={chapterNumber}
          onSelectChapter={(selectedBookId, chapterNum) => {
            setIsNavigationModalOpen(false);
            // Always default to Bible text view when switching books via modal
            setActiveView('bible');
            // V3: Update state via hook (single source of truth)
            navigateExternally(selectedBookId, chapterNum);
          }}
          onSelectVerse={handleSelectVerse}
          onSelectTopic={(topicId, category) => {
            setIsNavigationModalOpen(false);
            // Always default to Bible text view when navigating to topics
            setActiveView('bible');
            router.push({
              pathname: '/topics/[topicId]',
              params: { topicId, category },
            });
          }}
        />
      </View>
    </BibleInteractionProvider>
  );
}

/**
 * Chapter Header Component
 *
 * Fixed header with book/chapter title and action icons
 * - Chapter text (clickable to open chapter selector)
 * - Bible view icon (shows Bible reading mode)
 * - Explanations view icon (shows AI explanations mode)
 * - Offline indicator (shows when offline)
 * - Hamburger menu icon (opens menu)
 *
 * V3: Receives bookName and chapterNumber as props from state layer.
 * No hooks or context used inside for navigation state.
 */
interface ChapterHeaderProps {
  bookName: string;
  chapterNumber: number;
  activeView: ViewMode;
  /**
   * Shared visual progress (0 = Bible, 1 = Insight). Owned by ChapterScreen
   * and shared with ChapterPage so the toggle pill and content opacity flip
   * on the UI thread in the same frame as the tap.
   */
  toggleProgress: SharedValue<number>;
  onNavigationPress: () => void;
  onViewChange: (view: ViewMode) => void;
  onMenuPress: () => void;
  navigationModalVisible?: boolean;
  /**
   * Active Bible version key (e.g. "NASB1995", "VDC"). Shown as a small
   * subtitle below the book/chapter title so the user always sees which
   * translation they're reading without opening the settings dropdown.
   */
  bibleVersion?: string;
  /** Book id for the narration button; omitted where audio is not offered. */
  audioBookId?: number;
}

/**
 * The track's inset is also the gap between the two tabs, which is how far past
 * the Bible tab the indicator slides to sit under Insight.
 */
const TOGGLE_GAP = pillSpecs.switcher.inset;

/** A tab is 36 tall inside the 44 track; the slop gives it the full track height to tap. */
const TOGGLE_HIT_SLOP = { top: pillSpecs.switcher.inset, bottom: pillSpecs.switcher.inset };

function ChapterHeader({
  audioBookId,
  bookName,
  chapterNumber,
  activeView,
  toggleProgress,
  onNavigationPress,
  onViewChange,
  onMenuPress,
  navigationModalVisible,
  bibleVersion,
}: ChapterHeaderProps) {
  // Get theme directly inside ChapterHeader (no props drilling)
  const { colors, mode } = useTheme();
  const headerSpecs = getHeaderSpecs(mode);
  const pageMargin = usePageMargin();
  const styles = useMemo(
    () => createHeaderStyles(headerSpecs, colors, pageMargin),
    [headerSpecs, colors, pageMargin]
  );
  const insets = useSafeAreaInsets();

  const bibleButtonWidth = useSharedValue(0);
  const insightButtonWidth = useSharedValue(0);

  // The same stretch-and-settle pill as every switcher. It starts the moment toggleProgress starts
  // to move (UI thread), without waiting for the view to re-render.
  const { left: pillLeft, right: pillRight } = useSwitcherSlide(activeView === 'bible' ? 0 : 1, 2, {
    toggleProgress,
  });

  // Animated text colors — driven by toggleProgress, independent of
  // activeView prop reconciliation. Each button text interpolates
  // between inactive and active color based on the indicator position.
  const inactiveColor = headerSpecs.toggleLabelColor;
  const activeColor = colors.onGold;
  const bibleTextStyle = useAnimatedStyle(() => {
    'worklet';
    return {
      color: interpolateColor(
        tabCoverage(pillLeft.value, pillRight.value, 0),
        [0, 1],
        [inactiveColor, activeColor]
      ),
    };
  });
  const insightTextStyle = useAnimatedStyle(() => {
    'worklet';
    return {
      color: interpolateColor(
        tabCoverage(pillLeft.value, pillRight.value, 1),
        [0, 1],
        [inactiveColor, activeColor]
      ),
    };
  });

  // Measure individual button widths
  const handleBibleLayout = (event: LayoutChangeEvent) => {
    const { width } = event.nativeEvent.layout;
    bibleButtonWidth.value = width;
  };

  const handleInsightLayout = (event: LayoutChangeEvent) => {
    const { width } = event.nativeEvent.layout;
    insightButtonWidth.value = width;
  };

  // Animated style for the indicator (runs on native thread)
  const indicatorAnimatedStyle = useAnimatedStyle(() => {
    'worklet';
    // The pill's edges: it stretches towards the tapped side, then the back edge springs after it
    const translateX = pillLeft.value * (bibleButtonWidth.value + TOGGLE_GAP);
    const end = bibleButtonWidth.value + pillRight.value * (TOGGLE_GAP + insightButtonWidth.value);
    const width = end - translateX;

    return {
      transform: [{ translateX }],
      width: Math.max(0, width),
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
    <View style={[styles.header, { paddingTop: insets.top + spacing.md }]} testID="chapter-header">
      {/* Chapter Title Button (clickable to open navigation) */}
      <Tappable
        onPress={handleNavigationPress}
        style={styles.chapterButton}
        accessibilityLabel={`Select chapter, currently ${bookName} ${chapterNumber}`}
        accessibilityRole="button"
        accessibilityHint="Opens chapter selection menu"
        testID="chapter-selector-button"
      >
        <View style={styles.chapterButtonColumn}>
          <View style={styles.chapterButtonContent}>
            {/* One line, shrinking to fit: two lines broke "2 Corinthians" after the "2" on a
                narrow screen (Andy, iPhone Duo folded, 2026-12-29) */}
            <Text
              style={styles.headerTitle}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.6}
              maxFontSizeMultiplier={headerSpecs.maxFontScale}
              testID="chapter-header-text"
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
            <Text
              style={styles.versionSubtitle}
              maxFontSizeMultiplier={headerSpecs.maxFontScale}
              testID="chapter-header-version"
            >
              {bibleVersion}
            </Text>
          ) : null}
        </View>
      </Tappable>

      {/* Action Icons */}
      <View style={styles.headerActions}>
        {/* Narration toggle — sits to the LEFT of the Bible/Insight pill so the
            controls that were already here (offline dot, menu) keep the
            positions people reach for. Bible view only; the Insight view has
            its own explanation-audio entry. Details live in the player dock. */}
        {activeView === 'bible' && audioBookId ? (
          <ScriptureAudioButton bookId={audioBookId} chapterNumber={chapterNumber} />
        ) : null}

        {/* Bible/Commentary Toggle (Figma pill-style) */}
        <View style={styles.toggleContainer}>
          {/* Sliding indicator background */}
          <Animated.View style={[styles.toggleIndicator, indicatorAnimatedStyle]} />
          <Pressable
            onPress={() => onViewChange('bible')}
            style={({ pressed }) => [styles.toggleButton, pressed && styles.toggleButtonPressed]}
            hitSlop={TOGGLE_HIT_SLOP}
            onLayout={handleBibleLayout}
            accessibilityLabel="Bible reading view"
            accessibilityRole="button"
            accessibilityState={{ selected: activeView === 'bible' }}
            testID="bible-view-toggle"
          >
            <Animated.Text
              style={[
                styles.toggleText,
                activeView === 'bible' && styles.toggleTextOnGold,
                bibleTextStyle,
              ]}
              numberOfLines={1}
              maxFontSizeMultiplier={headerSpecs.maxFontScale}
            >
              Bible
            </Animated.Text>
          </Pressable>
          <Pressable
            onPress={() => onViewChange('explanations')}
            style={({ pressed }) => [styles.toggleButton, pressed && styles.toggleButtonPressed]}
            hitSlop={TOGGLE_HIT_SLOP}
            onLayout={handleInsightLayout}
            accessibilityLabel="Insight view"
            accessibilityRole="button"
            accessibilityState={{ selected: activeView === 'explanations' }}
            testID="commentary-view-toggle"
          >
            <Animated.Text
              style={[
                styles.toggleText,
                activeView === 'explanations' && styles.toggleTextOnGold,
                insightTextStyle,
              ]}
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
        <Tappable
          onPress={onMenuPress}
          style={styles.iconButton}
          accessibilityLabel="Open menu"
          accessibilityRole="button"
          testID="hamburger-menu-button"
        >
          <Icon name="menu" size={headerSpecs.iconSize} color={headerSpecs.iconColor} />
        </Tappable>
      </View>
    </View>
  );
}

/**
 * Creates styles for ChapterHeader component
 */
const createHeaderStyles = (
  headerSpecs: ReturnType<typeof getHeaderSpecs>,
  themeColors: ReturnType<typeof import('@/theme/tokens').getColors>,
  pageMargin: number
) =>
  StyleSheet.create({
    header: {
      minHeight: headerSpecs.height,
      backgroundColor: headerSpecs.backgroundColor,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: headerSpecs.lineColor,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: pageMargin,
      paddingBottom: spacing.sm,
    },
    chapterButton: {
      flexShrink: 1,
      marginRight: spacing.sm,
      padding: spacing.xs,
      // The label, not its tap area, sits on the page margin
      marginLeft: -spacing.xs,
      minHeight: headerSpecs.rowHeight,
      justifyContent: 'center',
    },
    chapterButtonColumn: {
      flexShrink: 1,
      flexDirection: 'column',
      alignItems: 'flex-start',
    },
    chapterButtonContent: {
      flexShrink: 1,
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
    headerActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.lg,
      // The menu icon, not its 44 tap area, sits on the page margin
      marginRight: -(44 - headerSpecs.iconSize) / 2,
    },
    iconButton: {
      padding: spacing.xs,
      minWidth: 44,
      minHeight: 44,
      justifyContent: 'center',
      alignItems: 'center',
    },
    // Bible / Insight switcher (pillSpecs.switcher): a 44 track with the two tabs
    // inset by 4 on every side, and a gold indicator the size of the selected tab.
    toggleContainer: {
      backgroundColor: headerSpecs.toggleTrackColor,
      borderRadius: pillSpecs.radius,
      height: pillSpecs.switcher.height,
      padding: pillSpecs.switcher.inset,
      flexDirection: 'row',
      gap: TOGGLE_GAP,
      position: 'relative',
    },
    toggleIndicator: {
      position: 'absolute',
      height: pillSpecs.switcher.tabHeight,
      backgroundColor: themeColors.gold,
      borderRadius: pillSpecs.radius,
      top: pillSpecs.switcher.inset,
      left: pillSpecs.switcher.inset,
    },
    toggleButton: {
      paddingHorizontal: 10,
      borderRadius: pillSpecs.radius,
      height: pillSpecs.switcher.tabHeight,
      justifyContent: 'center',
      alignItems: 'center',
      backgroundColor: 'transparent',
      zIndex: 1,
    },
    toggleButtonPressed: {
      opacity: interaction.pressedOpacity,
    },
    // The colour is animated (see bibleTextStyle / insightTextStyle); this is the resting value.
    toggleText: {
      fontSize: pillSpecs.switcher.labelFontSize,
      fontWeight: headerSpecs.toggleLabelFontWeight,
      lineHeight: lineHeights.bodySmall,
      color: themeColors.textPrimary,
    },
    // The selected side is dark text on gold
    toggleTextOnGold: { fontWeight: fontWeights.onGold },
  });

/**
 * Creates styles for ChapterScreen component
 */
const createStyles = (
  colors: ReturnType<typeof import('@/theme/tokens').getColors>,
  _mode: 'light' | 'dark'
) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background, // Match content background to prevent flash during route updates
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
    // Opaque skeleton overlay used during view/tab transitions. Covers the
    // pager only (chrome stays visible). Background matches the screen so
    // the previous content is fully masked while reconciliation runs.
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
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: spacing.xxl,
    },
    errorText: {
      fontSize: fontSizes.body,
      color: colors.textSecondary,
      textAlign: 'center',
    },
  });
