/**
 * VerseMateTooltip Component
 *
 * Unified tooltip for all verse interactions - replaces ManualHighlightTooltip and VerseInsightTooltip.
 * Displays verse insight with context-aware actions.
 *
 * Features:
 * - Shows verse reference as title
 * - Displays verse insight (expandable with button + swipe gestures)
 * - Single verse: starts expanded
 * - Multi-verse: starts collapsed
 * - Context-aware actions:
 *   - Plain verse -> "Save as My Highlight" (opens color picker)
 *   - Highlighted verse -> Shows color info + "Remove Highlight" (red)
 * - Swipe up to expand, swipe down to dismiss
 *
 * @see Task 4.7 - Analytics tracking for VERSEMATE_TOOLTIP_OPENED
 * @see Time-Based Analytics - TOOLTIP_READING_DURATION tracking (3-second threshold)
 */

import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Dimensions,
  Modal,
  PanResponder,
  type PanResponderCallbacks,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Reanimated, {
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DeleteConfirmationModal } from '@/components/bible/DeleteConfirmationModal';
import SignInModal from '@/components/bible/SignInModal';
import SignUpModal from '@/components/bible/SignUpModal';
import { getHighlightColor } from '@/constants/highlight-colors';
import { useTheme } from '@/contexts/ThemeContext';
import { useBibleVersion } from '@/hooks/use-bible-version';
import { useDeviceInfo } from '@/hooks/use-device-info';
import { usePreferredLanguage } from '@/hooks/use-preferred-language';
import { AnalyticsEvent, analytics } from '@/lib/analytics';
import type { VersemateTooltipSource } from '@/lib/analytics/types';
import { sheetDragDecision, sheetDragDismisses } from '@/lib/bible/sheet-drag';
import { Markdown } from '@/lib/markdown/Markdown';
import { perfTimer, perfTrace } from '@/lib/perf';
import { useBibleByLine } from '@/src/api';
import { fontSizes, fontWeights, type getColors, spacing } from '@/theme/tokens';
import type { HighlightGroup } from '@/utils/bible/groupConsecutiveHighlights';
import { parseByLineExplanation } from '@/utils/bible/parseByLineExplanation';
import { quoteScripture } from '@/utils/bible/quoteScripture';
import { generateChapterShareUrl } from '@/utils/sharing/generate-chapter-share-url';

/**
 * Minimum duration in seconds for tooltip reading to be tracked
 * Filters out accidental taps or brief views
 */
const TOOLTIP_DURATION_THRESHOLD_SECONDS = 3;

interface VerseMateTooltipProps {
  /** Verse number (for plain verses) or null */
  verseNumber: number | null;
  /** Highlight group (for highlighted verses) or null */
  highlightGroup: HighlightGroup | null;
  /** Book ID */
  bookId: number;
  /** Chapter number */
  chapterNumber: number;
  /** Book name for title */
  bookName: string;
  /** Whether modal is visible */
  visible: boolean;
  /**
   * How the reader got here.
   *
   * The tooltip fires the analytics event but has no way of knowing what opened
   * it, so whoever opens it says. Required rather than defaulted, because a
   * default is how a new opener silently reports as an old one.
   */
  source: VersemateTooltipSource;
  /** Callback to close modal */
  onClose: () => void;
  /** Callback when user wants to save as highlight (plain verse only) */
  onSaveAsHighlight?: () => void;
  /** Callback to remove highlight group (highlighted verse only) */
  onRemoveHighlight?: (group: HighlightGroup) => void;
  /** Callback when user wants to change highlight color */
  onChangeColor?: (group: HighlightGroup) => void;
  /** Callback when user wants to add a note */
  onAddNote?: () => void;
  /** Callback when verse is copied (for showing toast and closing) */
  onCopy?: () => void;
  /** Verse text for copy/share actions */
  verseText?: string;
  /** Whether user is logged in (for save action) */
  isLoggedIn: boolean;
  /** Whether to use a system Modal (true) or a View overlay (false) */
  useModal?: boolean;
}

/**
 * VerseMateTooltip Component
 *
 * Unified bottom sheet modal for all verse interactions.
 */
export function VerseMateTooltip({
  verseNumber,
  highlightGroup,
  bookId,
  chapterNumber,
  bookName,
  visible,
  source,
  onClose,
  onSaveAsHighlight,
  onRemoveHighlight,
  onChangeColor,
  onAddNote,
  onCopy,
  verseText,
  isLoggedIn,
  useModal = true,
}: VerseMateTooltipProps) {
  const { colors, mode } = useTheme();
  const { bibleVersion } = useBibleVersion();
  const preferredLanguage = usePreferredLanguage();
  const insets = useSafeAreaInsets();
  const { isTablet, isLandscape, useSplitView, splitRatio, splitViewMode } = useDeviceInfo();
  const { width: windowWidth } = useWindowDimensions();

  // Calculate dynamic width for tooltip positioning
  // In split view: align over the insights panel (right panel)
  // In tablet portrait: center with 75% width
  // In tablet landscape full screen: position on right side with 50% width
  const tooltipWidth =
    useSplitView && splitViewMode !== 'left-full'
      ? windowWidth * (1 - splitRatio)
      : isTablet
        ? isLandscape
          ? windowWidth * 0.5
          : windowWidth * 0.75
        : undefined;

  const { styles, markdownStyles } = useMemo(
    () => createStyles(colors, insets.bottom, isTablet, isLandscape, useSplitView, tooltipWidth),
    [colors, insets.bottom, isTablet, isLandscape, useSplitView, tooltipWidth]
  );

  // ... (rest of the component state and hooks)

  // Determine if this is a highlighted verse or plain verse
  const isHighlighted = !!highlightGroup;
  const targetVerseNumber = highlightGroup?.startVerse ?? verseNumber;
  const startVerse = highlightGroup?.startVerse ?? verseNumber ?? 0;
  const endVerse = highlightGroup?.endVerse ?? verseNumber ?? 0;
  const isMultiVerse = startVerse !== endVerse;

  // Internal visibility state to keep Modal mounted during exit animation
  const [internalVisible, setInternalVisible] = useState(visible);

  // State for showing verse insight - always expanded
  const [expanded, setExpanded] = useState(true);

  // State for delete confirmation modal
  const [showDeleteConfirmation, setShowDeleteConfirmation] = useState(false);

  // State for auth modals - 'signup' is default since most users don't have accounts
  const [authModalType, setAuthModalType] = useState<'signin' | 'signup' | null>(null);

  // Form State for Auth Modals (hoisted to preserve data across orientation/layout changes)
  const [signInEmail, setSignInEmail] = useState('');
  const [signInPassword, setSignInPassword] = useState('');

  const [signUpFirstName, setSignUpFirstName] = useState('');
  const [signUpLastName, setSignUpLastName] = useState('');
  const [signUpEmail, setSignUpEmail] = useState('');
  const [signUpPassword, setSignUpPassword] = useState('');
  const [signUpConfirmPassword, setSignUpConfirmPassword] = useState('');

  // Ref to track if analytics event has been fired for this tooltip open
  const hasTrackedOpen = useRef(false);

  // Ref to track when tooltip was opened (for duration tracking)
  const openTimestampRef = useRef<number | null>(null);

  // Get screen height to start modal completely off-screen
  const screenHeight = Dimensions.get('window').height;

  // Animated values
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(screenHeight)).current;
  const expansionAnim = useSharedValue(1); // Always start expanded (Reanimated)

  // Fetch by-line explanation for the chapter. Threading bibleVersion
  // here so the verse references inside the commentary render in the
  // user's selected translation (VDC, RIV, etc.) rather than NASB1995.
  const { data: byLineData, isLoading: isByLineLoading } = useBibleByLine(
    bookId,
    chapterNumber,
    bibleVersion,
    {
      enabled: !!targetVerseNumber && visible,
      // The reader's own language, exactly as ChapterPage passes it.
      //
      // It used to pass none, which (a) asked the server for its default
      // language rather than the reader's, and (b) made the local lookup search
      // for `en` while the offline commentary is stored as `en-US`. That missed
      // every time, so Verse Insight went to the NETWORK even with the
      // commentary downloaded — measured at 350ms on the simulator's Wi-Fi, and
      // on plane Wi-Fi the spinner Andy kept seeing (2026-09-28). Same query key
      // as the reader's By-Line, too, so a chapter already open in Insight
      // serves the sheet from memory.
      language: preferredLanguage,
    }
  );

  /**
   * How long the analysis took to appear after the sheet opened — the number
   * behind "the byline takes time to load in Verse Insight despite being
   * downloaded". Paired with the `explanation.fetch` trace, which says which
   * path (SQLite or network) served it. Perf builds only.
   */
  const openTimer = useRef<(() => number) | null>(null);
  useEffect(() => {
    if (visible && targetVerseNumber) {
      openTimer.current = perfTimer();
      // Which path served it (SQLite or network) is in `explanation.fetch`; a
      // cache hit shows up here as an `insight.ready` of ~0ms.
      perfTrace('insight.open', { book: bookId, ch: chapterNumber, verse: targetVerseNumber });
    } else {
      openTimer.current = null;
    }
  }, [visible, targetVerseNumber, bookId, chapterNumber]);
  useEffect(() => {
    if (openTimer.current && byLineData?.content) {
      perfTrace('insight.ready', {
        book: bookId,
        ch: chapterNumber,
        verse: targetVerseNumber,
        ms: openTimer.current(),
      });
      openTimer.current = null;
    }
  }, [byLineData?.content, bookId, chapterNumber, targetVerseNumber]);

  // Parse the insight for the specific verses
  const insightText = useMemo(() => {
    if (!byLineData?.content || !targetVerseNumber) return null;

    return parseByLineExplanation(byLineData.content, '', chapterNumber, startVerse, endVerse);
  }, [byLineData, chapterNumber, startVerse, endVerse, targetVerseNumber]);

  // Helper to animate open
  const animateOpen = () => {
    setInternalVisible(true);
    // Record the open timestamp for duration tracking
    openTimestampRef.current = Date.now();

    Animated.parallel([
      Animated.timing(backdropOpacity, {
        toValue: 1,
        duration: 200,
        useNativeDriver: true,
      }),
      Animated.spring(slideAnim, {
        toValue: 0,
        useNativeDriver: true,
        damping: 20,
        stiffness: 90,
      }),
    ]).start();
  };

  // Helper to animate close
  const animateClose = (callback?: () => void) => {
    // Calculate and track duration (Time-Based Analytics)
    if (openTimestampRef.current && targetVerseNumber) {
      const durationMs = Date.now() - openTimestampRef.current;
      const durationSeconds = Math.floor(durationMs / 1000);

      // Only track if tooltip was open for >= 3 seconds (filter accidental taps)
      if (durationSeconds >= TOOLTIP_DURATION_THRESHOLD_SECONDS) {
        analytics.track(AnalyticsEvent.TOOLTIP_READING_DURATION, {
          duration_seconds: durationSeconds,
          bookId,
          chapterNumber,
          verseNumber: targetVerseNumber,
        });
      }
    }

    Animated.parallel([
      Animated.timing(backdropOpacity, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }),
      Animated.spring(slideAnim, {
        toValue: screenHeight,
        useNativeDriver: true,
        damping: 20,
        stiffness: 90,
        overshootClamping: true,
        restDisplacementThreshold: 40,
        restSpeedThreshold: 40,
      }),
    ]).start();

    // Force cleanup after 150ms to prevent "spring tail" blocking the UI
    setTimeout(() => {
      setInternalVisible(false);
      setExpanded(true); // Reset to default state
      expansionAnim.value = 1;
      hasTrackedOpen.current = false; // Reset tracking flag
      openTimestampRef.current = null; // Reset open timestamp
      if (callback) callback();
    }, 150);
  };

  // Handle expansion animation
  useEffect(() => {
    expansionAnim.value = withSpring(expanded ? 1 : 0, {
      damping: 20,
      stiffness: 90,
    });
  }, [expanded, expansionAnim]);

  // Watch for prop changes to trigger animations
  useEffect(() => {
    if (visible) {
      // Always start expanded
      const shouldBeExpanded = true;
      setExpanded(shouldBeExpanded);
      expansionAnim.value = 1; // Set immediately without animation
      animateOpen();

      // Track analytics: VERSEMATE_TOOLTIP_OPENED (Task 4.7)
      // Only track once per tooltip open, not on re-renders
      if (!hasTrackedOpen.current && targetVerseNumber) {
        hasTrackedOpen.current = true;
        analytics.track(AnalyticsEvent.VERSEMATE_TOOLTIP_OPENED, {
          bookId,
          chapterNumber,
          verseNumber: targetVerseNumber,
          source,
        });
      }
    } else if (internalVisible) {
      animateClose();
    }
  }, [
    visible,
    // biome-ignore lint/correctness/useExhaustiveDependencies: React Compiler handles memoization
    animateOpen,
    // biome-ignore lint/correctness/useExhaustiveDependencies: React Compiler handles memoization
    animateClose,
    internalVisible,
    expansionAnim,
    bookId,
    chapterNumber,
    targetVerseNumber,
  ]);

  // Handle explicit dismiss (user action)
  const handleDismiss = () => {
    animateClose(() => {
      onClose();
    });
  };

  // Auto-close tooltip when switching to insight-only screen (right-full mode)
  // Tooltips are supported in split view and full Bible screen, but not in insight-only
  useEffect(() => {
    if (visible && splitViewMode === 'right-full') {
      handleDismiss();
    }
    // biome-ignore lint/correctness/useExhaustiveDependencies: React Compiler handles memoization of handleDismiss
  }, [visible, splitViewMode, handleDismiss]);

  // Handle save as highlight (plain verse only)
  const handleSave = () => {
    animateClose(() => {
      onSaveAsHighlight?.();
    });
  };

  // Handle remove button press - show confirmation (highlighted verse only)
  const handleRemove = () => {
    setShowDeleteConfirmation(true);
  };

  // Handle confirmed deletion
  const handleConfirmDelete = () => {
    setShowDeleteConfirmation(false);
    if (!highlightGroup) return;

    animateClose(() => {
      onRemoveHighlight?.(highlightGroup);
    });
  };

  // Build verse reference title
  const verseReference =
    startVerse === endVerse
      ? `${bookName} ${chapterNumber}:${startVerse}`
      : `${bookName} ${chapterNumber}:${startVerse}-${endVerse}`;

  // Helper to get share content
  const getShareContent = () => {
    let content = `${quoteScripture(verseText ?? '')}\n\n- ${verseReference} ${bibleVersion}`;

    if (insightText) {
      // Strip markdown syntax for better readability in plain text
      const plainInsight = insightText
        .replace(/\*\*(.*?)\*\*/g, '$1') // Bold
        .replace(/\*(.*?)\*/g, '$1') // Italic
        .replace(/^###\s/gm, '') // H3 headers
        .replace(/^##\s/gm, '') // H2 headers
        .trim();

      content += `\n\nAnalysis:\n${plainInsight}`;
    }

    try {
      const url = generateChapterShareUrl(bookId, chapterNumber);
      content += `\n\n${url}`;
    } catch (_e) {
      // Ignore if URL gen fails (e.g. env var missing)
    }

    return content;
  };

  // Handle copy verse
  const handleCopy = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (!verseText) return;

    const payload = getShareContent();
    await Clipboard.setStringAsync(payload);

    // Show toast without closing modal
    onCopy?.();
  };

  // Handle share verse
  const handleShare = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (!verseText) return;

    const message = getShareContent();

    // For iOS, providing url separately might trigger rich link preview better in some apps
    // But message often takes precedence.
    let url: string | undefined;
    try {
      url = generateChapterShareUrl(bookId, chapterNumber);
    } catch {}

    await Share.share({
      message,
      url, // iOS only
      title: `${verseReference} ${bibleVersion}`, // Android dialog title
    });
    // Don't dismiss - user might want to do more actions
  };

  // Handle change color (highlighted verses only)
  const handleChangeColor = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (!highlightGroup) return;

    animateClose(() => {
      onChangeColor?.(highlightGroup);
    });
  };

  // Handle add note
  const handleAddNote = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    animateClose(() => {
      onAddNote?.();
    });
  };

  // Keep refs for PanResponder closure
  const dismissRef = useRef(handleDismiss);
  const expandRef = useRef((val: boolean) => setExpanded(val));
  const isExpandedRef = useRef(expanded);

  useEffect(() => {
    dismissRef.current = handleDismiss;
    expandRef.current = setExpanded;
    isExpandedRef.current = expanded;
  });

  /**
   * How far the analysis is scrolled.
   *
   * The pan responder used to be attached to the header grabber ALONE, so a
   * drag anywhere on the body of the sheet was never offered to it — iOS
   * rubber-banded the ScrollView instead and the sheet sprang back. Reported
   * as "if I push down on this window - don't 'bounce down' and instead got to
   * drag down to close". The sheet now claims a downward drag whenever the
   * content is already at the top; below the top the ScrollView keeps the
   * gesture, so scrolling a long analysis still works.
   */
  const scrollOffsetRef = useRef(0);
  // A new verse starts at the top; a stale offset from the last one would
  // refuse the drag until the reader scrolled.
  // biome-ignore lint/correctness/useExhaustiveDependencies: targetVerseNumber is the trigger, not a value read inside
  useEffect(() => {
    scrollOffsetRef.current = 0;
  }, [targetVerseNumber]);

  const dragFromTopRef = useRef(true);
  const springBack = () => {
    Animated.spring(slideAnim, {
      toValue: 0,
      useNativeDriver: true,
      damping: 20,
      stiffness: 90,
    }).start();
  };

  const sheetDrag: PanResponderCallbacks = {
    // Android's native scroll can take the gesture back mid-drag: never
    // leave the sheet stranded part-way down when it does.
    onPanResponderTerminate: springBack,
    onPanResponderMove: (_, gestureState) => {
      // Only a downward drag that began at the top slides the whole sheet.
      if (gestureState.dy > 0 && dragFromTopRef.current) {
        slideAnim.setValue(gestureState.dy);
      }
    },
    onPanResponderRelease: (_, gestureState) => {
      // A drag that began mid-analysis was scrolling, not moving the sheet.
      if (!dragFromTopRef.current) {
        springBack();
        return;
      }
      // Swipe Up -> Expand (if not already)
      if (gestureState.dy < -50 && !isExpandedRef.current) {
        expandRef.current(true);
      }
      // Swipe Down -> Dismiss. Velocity as well as distance: a quick flick
      // is a dismissal even when it covers little ground, which is most of
      // what "make it easier to close" means in practice.
      else if (sheetDragDismisses(gestureState.dy, gestureState.vy * 1000)) {
        dismissRef.current();
      }
      // Snap back if dragged down but not enough
      else if (gestureState.dy > 0) {
        springBack();
      }
    },
  };

  // Pan responder for swipe-to-dismiss AND expand
  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, gestureState) =>
        Math.abs(gestureState.dy) > Math.abs(gestureState.dx) &&
        sheetDragDecision(scrollOffsetRef.current, gestureState.dy) === 'activate',
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        dragFromTopRef.current = scrollOffsetRef.current <= 0;
      },
      ...sheetDrag,
    })
  ).current;

  const headerPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        dragFromTopRef.current = true;
      },
      ...sheetDrag,
    })
  ).current;

  // Animated style for expansion (Reanimated — runs on UI thread)
  // Fade the insight in. We deliberately no longer animate (or cap) maxHeight
  // here: clamping the analysis to a fixed-height inner box and nesting a
  // ScrollView inside it trapped the scroll so the full analysis couldn't be
  // reached (#9). The whole modal body now scrolls as one region instead.
  const insightAnimatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(expansionAnim.value, [0, 0.5, 1], [0, 0, 1]),
  }));

  // Don't render anything if we have no data
  if (!targetVerseNumber && !internalVisible) return null;
  if (!targetVerseNumber) return null;

  // Get color for display (highlighted verses only)
  const highlightColorHex = highlightGroup
    ? getHighlightColor(highlightGroup.color, mode)
    : undefined;

  const content = (
    /* Main Container - positions content at bottom */
    <View key={`tooltip-${useModal}`} style={styles.overlay} pointerEvents="box-none">
      {/* Animated Backdrop */}
      <Animated.View
        style={[
          styles.backdrop,
          { opacity: backdropOpacity },
          // Constrain backdrop to right panel only in split view mode (left panel should stay visible)
          // In full screen tablet mode, backdrop covers whole screen
          !useModal && useSplitView && splitViewMode !== 'left-full' && tooltipWidth
            ? {
                left: windowWidth - tooltipWidth,
                width: tooltipWidth,
              }
            : undefined,
        ]}
        pointerEvents="auto"
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={handleDismiss} />
      </Animated.View>

      {/* Animated Modal Content */}
      <Animated.View
        style={[styles.container, { transform: [{ translateY: slideAnim }] }]}
        pointerEvents="auto"
        testID="verse-insight-sheet"
        {...panResponder.panHandlers}
      >
        {/* Header with pan responder for swipe */}
        <View
          style={styles.header}
          testID="verse-insight-sheet-header"
          {...headerPanResponder.panHandlers}
        >
          <View style={styles.handle} />
          <Text style={styles.verseMateHeader}>Verse Insight</Text>
        </View>

        {/* Content — single scroll region so the full analysis is always
            reachable (#9). Actions footer stays fixed below. */}
        <View style={styles.contentContainer}>
          <ScrollView
            style={styles.scrollContainer}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            scrollEventThrottle={16}
            onScroll={(e) => {
              scrollOffsetRef.current = e.nativeEvent.contentOffset.y;
            }}
            onScrollEndDrag={(e) => {
              if (e.nativeEvent.contentOffset.y <= -PULL_TO_DISMISS) handleDismiss();
            }}
          >
            <View style={{ paddingHorizontal: spacing.lg }}>
              {/* Title with optional color indicator */}
              <View style={styles.titleRow}>
                <Text style={styles.title}>{verseReference}</Text>
                {isHighlighted && highlightGroup && onChangeColor && (
                  <Pressable style={styles.colorBadge} onPress={handleChangeColor}>
                    <View style={[styles.colorIndicator, { backgroundColor: highlightColorHex }]} />
                    <Text style={styles.colorText}>
                      {highlightGroup.color.charAt(0).toUpperCase() + highlightGroup.color.slice(1)}
                    </Text>
                  </Pressable>
                )}
              </View>

              {/* Verse Text (Single verse only) */}
              {verseText && !isMultiVerse && (
                <Text style={styles.verseText}>{quoteScripture(verseText)}</Text>
              )}
            </View>

            {/* Insight Section (Always Expanded) */}
            <View style={styles.insightContainer}>
              <Reanimated.View style={[styles.insightContentWrapper, insightAnimatedStyle]}>
                {isByLineLoading ? (
                  <View style={styles.loadingContainer}>
                    <ActivityIndicator size="small" color={colors.goldText} />
                  </View>
                ) : insightText ? (
                  <>
                    <Text style={styles.analysisTitle}>Analysis</Text>
                    <View style={[styles.insightScroll, styles.insightScrollContent]}>
                      <Markdown style={markdownStyles}>{insightText}</Markdown>
                    </View>
                  </>
                ) : (
                  <View style={styles.emptyInsightContainer}>
                    <Text style={styles.insightEmptyText}>
                      No specific insight available for{' '}
                      {isMultiVerse ? 'these verses' : 'this verse'}.
                    </Text>
                  </View>
                )}
              </Reanimated.View>
            </View>
          </ScrollView>

          {/* Actions Footer - Context-aware */}
          <View style={styles.actionsContainer}>
            {/* Action Buttons Row - Always visible */}
            <View style={styles.actionButtonsRow}>
              <Pressable style={styles.actionButton} onPress={handleCopy}>
                <Ionicons name="copy-outline" size={20} color={colors.textPrimary} />
                <Text style={styles.actionButtonText}>Copy</Text>
              </Pressable>

              <Pressable style={styles.actionButton} onPress={handleShare}>
                <Ionicons name="share-outline" size={20} color={colors.textPrimary} />
                <Text style={styles.actionButtonText}>Share</Text>
              </Pressable>

              {isHighlighted && onChangeColor && (
                <Pressable style={styles.actionButton} onPress={handleChangeColor}>
                  <Ionicons name="color-palette-outline" size={20} color={colors.textPrimary} />
                  <Text style={styles.actionButtonText}>Color</Text>
                </Pressable>
              )}

              {onAddNote && (
                <Pressable style={styles.actionButton} onPress={handleAddNote}>
                  <Ionicons name="create-outline" size={20} color={colors.textPrimary} />
                  <Text style={styles.actionButtonText}>Note</Text>
                </Pressable>
              )}
            </View>

            {/* Primary Action - Context-aware. With no save handler (the Jesus
                event's sheet, the reader's deep-link sheet) there is no save or
                "sign in to save": either would close the sheet and save nothing. */}
            {isHighlighted ? (
              // Highlighted verse - show remove button
              <Pressable
                style={[
                  styles.secondaryButton,
                  { flexDirection: 'row', gap: spacing.xs, justifyContent: 'center' },
                ]}
                onPress={handleRemove}
              >
                <Ionicons name="trash-outline" size={20} color={colors.textPrimary} />
                <Text style={styles.secondaryButtonText}>Remove Highlight</Text>
              </Pressable>
            ) : !onSaveAsHighlight ? null : isLoggedIn ? (
              // Plain verse - show save button
              <Pressable
                style={[
                  styles.secondaryButton,
                  { flexDirection: 'row', gap: spacing.xs, justifyContent: 'center' },
                ]}
                onPress={handleSave}
              >
                <Ionicons name="bookmark-outline" size={20} color={colors.textPrimary} />
                <Text style={styles.secondaryButtonText}>Save as My Highlight</Text>
              </Pressable>
            ) : (
              // Plain verse - not logged in
              <Pressable style={styles.loginPrompt} onPress={() => setAuthModalType('signin')}>
                <Ionicons name="log-in-outline" size={20} color={colors.goldText} />
                <Text style={styles.loginPromptText}>
                  Sign in to save this verse to your collection
                </Text>
              </Pressable>
            )}

            {/* Close Button */}
            <Pressable style={styles.closeButton} onPress={handleDismiss}>
              <Text style={styles.closeButtonText}>Close</Text>
            </Pressable>
          </View>
        </View>
      </Animated.View>
    </View>
  );

  if (useModal) {
    return (
      <Modal
        visible={internalVisible}
        transparent
        animationType="none"
        onRequestClose={handleDismiss}
      >
        {!authModalType && content}
        {/* Delete Confirmation Modal */}
        {highlightGroup && (
          <DeleteConfirmationModal
            visible={showDeleteConfirmation}
            onCancel={() => setShowDeleteConfirmation(false)}
            onConfirm={handleConfirmDelete}
            title="Remove Highlight Group"
            message={`This will delete the whole highlighted group (${
              startVerse === endVerse ? `verse ${startVerse}` : `verses ${startVerse}-${endVerse}`
            })`}
          />
        )}
        {/* Auth Modals */}
        <SignUpModal
          key="signup-modal"
          visible={authModalType === 'signup'}
          onClose={() => setAuthModalType(null)}
          onSwitchToSignIn={() => setAuthModalType('signin')}
          onAuthSuccess={onClose}
          useModal={useModal}
          firstName={signUpFirstName}
          setFirstName={setSignUpFirstName}
          lastName={signUpLastName}
          setLastName={setSignUpLastName}
          email={signUpEmail}
          setEmail={setSignUpEmail}
          password={signUpPassword}
          setPassword={setSignUpPassword}
          confirmPassword={signUpConfirmPassword}
          setConfirmPassword={setSignUpConfirmPassword}
        />
        <SignInModal
          key="signin-modal"
          visible={authModalType === 'signin'}
          onClose={() => setAuthModalType(null)}
          onSwitchToSignUp={() => setAuthModalType('signup')}
          onAuthSuccess={onClose}
          useModal={useModal}
          email={signInEmail}
          setEmail={setSignInEmail}
          password={signInPassword}
          setPassword={setSignInPassword}
        />
      </Modal>
    );
  }

  // Non-modal rendering (Overlay)
  if (!internalVisible) return null;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {!authModalType && content}
      {/* Delete Confirmation Modal - Still needs to be Modal or handled properly */}
      {/* Since DeleteConfirmation is a separate component using Modal, it's fine */}
      {highlightGroup && (
        <DeleteConfirmationModal
          visible={showDeleteConfirmation}
          onCancel={() => setShowDeleteConfirmation(false)}
          onConfirm={handleConfirmDelete}
          title="Remove Highlight Group"
          message={`This will delete the whole highlighted group (${
            startVerse === endVerse ? `verse ${startVerse}` : `verses ${startVerse}-${endVerse}`
          })`}
        />
      )}
      {/* Auth Modals */}
      <SignUpModal
        key="signup-modal"
        visible={authModalType === 'signup'}
        onClose={() => setAuthModalType(null)}
        onSwitchToSignIn={() => setAuthModalType('signin')}
        onAuthSuccess={onClose}
        useModal={useModal}
        firstName={signUpFirstName}
        setFirstName={setSignUpFirstName}
        lastName={signUpLastName}
        setLastName={setSignUpLastName}
        email={signUpEmail}
        setEmail={setSignUpEmail}
        password={signUpPassword}
        setPassword={setSignUpPassword}
        confirmPassword={signUpConfirmPassword}
        setConfirmPassword={setSignUpConfirmPassword}
      />
      <SignInModal
        key="signin-modal"
        visible={authModalType === 'signin'}
        onClose={() => setAuthModalType(null)}
        onSwitchToSignUp={() => setAuthModalType('signup')}
        onAuthSuccess={onClose}
        useModal={useModal}
        email={signInEmail}
        setEmail={setSignInEmail}
        password={signInPassword}
        setPassword={setSignInPassword}
      />
    </View>
  );
}

/**
 * Creates all styles for VerseMateTooltip component
 */
const PULL_TO_DISMISS = 60;

const createStyles = (
  colors: ReturnType<typeof getColors>,
  bottomInset: number,
  _isTablet: boolean,
  isLandscape: boolean,
  useSplitView: boolean,
  tooltipWidth?: number
) => {
  const styles = StyleSheet.create({
    overlay: {
      flex: 1,
      justifyContent: 'flex-end',
      // Center align for tablet portrait only, right align for landscape/split view, stretch for mobile
      alignItems: tooltipWidth ? (useSplitView || isLandscape ? 'flex-end' : 'center') : 'stretch',
    },
    backdrop: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: colors.backdrop,
    },
    container: {
      backgroundColor: colors.backgroundElevated,
      borderTopLeftRadius: 16,
      borderTopRightRadius: tooltipWidth ? 0 : 16, // Remove corner radius if attached to right edge
      maxHeight: '95%',
      width: tooltipWidth ?? '100%',
      paddingBottom: bottomInset > 0 ? bottomInset : spacing.md,
    },
    contentContainer: {
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.md,
      paddingBottom: spacing.xs,
      flexShrink: 1,
    },
    scrollContainer: {
      flexShrink: 1,
    },
    header: {
      alignItems: 'center',
      paddingTop: spacing.sm,
      paddingBottom: spacing.md,
    },
    handle: {
      width: 40,
      height: 4,
      backgroundColor: colors.border,
      borderRadius: 2,
    },
    verseMateHeader: {
      fontSize: fontSizes.heading3,
      fontWeight: fontWeights.medium,
      color: colors.goldText,
      letterSpacing: 0.5,
      marginTop: spacing.sm,
    },
    titleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: spacing.md,
      gap: spacing.sm,
    },
    title: {
      fontSize: fontSizes.heading3,
      fontWeight: fontWeights.medium,
      color: colors.textPrimary,
      flex: 1,
    },
    verseText: {
      fontSize: fontSizes.body,
      fontStyle: 'italic',
      color: colors.textSecondary,
      marginTop: spacing.xs,
      marginBottom: spacing.sm,
      lineHeight: fontSizes.body * 1.5,
    },
    colorBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xs,
      backgroundColor: colors.background,
      borderRadius: 6,
      borderWidth: 1,
      borderColor: colors.border,
    },
    colorText: {
      fontSize: fontSizes.bodySmall,
      color: colors.textPrimary,
      fontWeight: fontWeights.medium,
    },
    colorIndicator: {
      width: 20,
      height: 20,
      borderRadius: 4,
      borderWidth: 1,
      borderColor: colors.border,
    },
    actionsContainer: {
      gap: spacing.sm,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.lg,
      paddingBottom: spacing.md,
      borderTopWidth: 1,
      borderTopColor: colors.divider,
      backgroundColor: colors.backgroundElevated,
    },
    actionButtonsRow: {
      flexDirection: 'row',
      justifyContent: 'space-around',
      gap: spacing.xs,
      marginBottom: spacing.sm,
    },
    actionButton: {
      flex: 1,
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: spacing.sm,
      paddingHorizontal: spacing.xs,
      borderRadius: 8,
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
      gap: 4,
      minHeight: 64,
    },
    actionButtonText: {
      fontSize: fontSizes.bodySmall,
      color: colors.textPrimary,
      fontWeight: fontWeights.medium,
      textAlign: 'center',
    },
    primaryButton: {
      backgroundColor: colors.gold,
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.lg,
      borderRadius: 8,
      alignItems: 'center',
      flexDirection: 'row',
      justifyContent: 'center',
      gap: spacing.xs,
    },
    primaryButtonText: {
      color: colors.background,
      fontSize: fontSizes.body,
      fontWeight: fontWeights.semibold,
    },
    removeButton: {
      backgroundColor: colors.error,
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.lg,
      borderRadius: 8,
      alignItems: 'center',
      flexDirection: 'row',
      justifyContent: 'center',
      gap: spacing.xs,
    },
    removeButtonText: {
      color: colors.white,
      fontSize: fontSizes.body,
      fontWeight: fontWeights.semibold,
    },
    secondaryButton: {
      backgroundColor: 'transparent',
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.lg,
      borderRadius: 8,
      alignItems: 'center',
      borderWidth: 1,
      borderColor: colors.border,
    },
    secondaryButtonText: {
      color: colors.textPrimary,
      fontSize: fontSizes.body,
      fontWeight: fontWeights.medium,
    },
    closeButton: {
      backgroundColor: colors.gold,
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.lg,
      borderRadius: 8,
      alignItems: 'center',
      borderWidth: 1,
      borderColor: colors.gold,
    },
    closeButtonText: {
      color: colors.background,
      fontSize: fontSizes.body,
      fontWeight: fontWeights.medium,
    },
    loginPrompt: {
      padding: spacing.lg,
      backgroundColor: colors.background,
      borderRadius: 8,
      alignItems: 'center',
      borderWidth: 1,
      borderColor: colors.gold,
      flexDirection: 'row',
      justifyContent: 'center',
      gap: spacing.sm,
    },
    loginPromptText: {
      fontSize: fontSizes.body,
      color: colors.goldText,
      textAlign: 'center',
      fontWeight: fontWeights.medium,
    },
    insightContainer: {
      paddingHorizontal: spacing.lg,
      paddingBottom: spacing.lg,
    },
    analysisTitle: {
      fontSize: fontSizes.heading3,
      fontWeight: fontWeights.semibold,
      color: colors.textPrimary,
      marginBottom: spacing.sm,
      marginTop: spacing.xs,
    },
    insightContentWrapper: {
      overflow: 'hidden',
    },
    insightScroll: {
      backgroundColor: colors.background,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: colors.border,
    },
    insightScrollContent: {
      padding: spacing.md,
      paddingBottom: spacing.md,
    },
    loadingContainer: {
      padding: spacing.lg,
      alignItems: 'center',
    },
    emptyInsightContainer: {
      padding: spacing.lg,
      alignItems: 'center',
      backgroundColor: colors.background,
      borderRadius: 8,
    },
    insightEmptyText: {
      fontSize: fontSizes.body,
      color: colors.textSecondary,
      fontStyle: 'italic',
      textAlign: 'center',
    },
  });

  /**
   * Markdown Styles
   */
  const markdownStyles = StyleSheet.create({
    body: {
      fontSize: fontSizes.body,
      lineHeight: fontSizes.body * 1.5,
      color: colors.textPrimary,
    },
    heading1: {
      fontSize: fontSizes.heading3,
      fontWeight: fontWeights.bold,
      color: colors.textPrimary,
      marginBottom: spacing.xs,
      marginTop: spacing.sm,
    },
    heading2: {
      fontSize: fontSizes.heading3,
      fontWeight: fontWeights.semibold,
      color: colors.textPrimary,
      marginBottom: spacing.xs,
      marginTop: spacing.sm,
    },
    paragraph: {
      fontSize: fontSizes.body,
      lineHeight: fontSizes.body * 1.5,
      color: colors.textPrimary,
      marginBottom: spacing.sm,
    },
    strong: {
      fontWeight: fontWeights.bold,
      color: colors.textPrimary,
    },
    em: {
      fontStyle: 'italic',
      color: colors.textPrimary,
    },
    blockquote: {
      backgroundColor: colors.background,
      borderLeftWidth: 4,
      borderLeftColor: colors.gold,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xs,
      marginBottom: spacing.sm,
    },
  });

  return { styles, markdownStyles };
};
