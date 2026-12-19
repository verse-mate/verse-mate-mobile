/**
 * AutoHighlightTooltip Component
 *
 * Displays information about an AI-generated auto-highlight.
 * Shows theme name, relevance score, and option to save as user highlight.
 *
 * Shown as a bottom sheet modal when user taps on an auto-highlighted verse.
 *
 * @see Task 4.7 - Analytics tracking for AUTO_HIGHLIGHT_TOOLTIP_VIEWED
 */

import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Dimensions,
  Modal,
  PanResponder,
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
import { BlurredBackdrop } from '@/components/ui/BlurredBackdrop';
import { DrawerActionButton } from '@/components/ui/DrawerActionButton';
import { DrawerHeader } from '@/components/ui/DrawerHeader';
import { createDrawerMarkdownStyles } from '@/components/ui/drawerMarkdownStyles';
import type { HighlightColor } from '@/constants/highlight-colors';
import { getHighlightColor } from '@/constants/highlight-colors';
import { MODAL_ORIENTATIONS } from '@/constants/modal';
import { useToast } from '@/contexts/ToastContext';
import { useBibleVersion } from '@/hooks/use-bible-version';
import { useDeviceInfo } from '@/hooks/use-device-info';
import { useElevatedTheme } from '@/hooks/use-elevated-theme';
import { AnalyticsEvent, analytics } from '@/lib/analytics';
import { Markdown } from '@/lib/markdown/Markdown';
import { useBibleByLine } from '@/src/api';
import { floatingEdge } from '@/theme/recipes';
import {
  controlSpecs,
  drawerSpecs,
  fontSizes,
  fontWeights,
  type getColors,
  radii,
  shapeSpecs,
  spacing,
} from '@/theme/tokens';
import type { AutoHighlight } from '@/types/auto-highlights';
import {
  extractVerseTextFromByLine,
  parseByLineExplanation,
} from '@/utils/bible/parseByLineExplanation';
import { quoteScripture } from '@/utils/bible/quoteScripture';

interface AutoHighlightTooltipProps {
  /** Auto-highlight to display info for */
  autoHighlight: AutoHighlight | null;
  /** Whether modal is visible */
  visible: boolean;
  /** Callback to close modal */
  onClose: () => void;
  /** Callback to save auto-highlight as user highlight */
  onSaveAsUserHighlight: (
    color: HighlightColor,
    verseRange: { start: number; end: number },
    selectedText?: string
  ) => void;
  /** Callback when save is successful */
  onSaveSuccess?: () => void;
  /** Callback when verse is copied */
  onCopy?: () => void;
  /** Callback when note button is pressed */
  onAddNote?: () => void;
  /** Book name for verse reference */
  bookName?: string;
  /** Whether user is logged in */
  isLoggedIn: boolean;
  /** Whether to use a system Modal (true) or a View overlay (false) */
  useModal?: boolean;
}

/**
 * AutoHighlightTooltip Component
 *
 * Bottom sheet modal showing auto-highlight details and actions.
 */
export function AutoHighlightTooltip({
  autoHighlight,
  visible,
  onClose,
  onSaveAsUserHighlight,
  onSaveSuccess,
  onCopy,
  onAddNote,
  bookName,
  isLoggedIn,
  useModal = true,
}: AutoHighlightTooltipProps) {
  const { showToast } = useToast();
  const { colors, mode } = useElevatedTheme();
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

  // Internal visibility state to keep Modal mounted during exit animation
  const [internalVisible, setInternalVisible] = useState(visible);

  // State for showing verse insight (expanded view) - always expanded
  const [expanded, setExpanded] = useState(true);

  // Ref to track if analytics event has been fired for this tooltip open
  const hasTrackedOpen = useRef(false);

  // Get screen height to start modal completely off-screen
  const screenHeight = Dimensions.get('window').height;

  // Animated values
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(screenHeight)).current;
  const expansionAnim = useSharedValue(1); // 0: collapsed, 1: expanded (Reanimated)

  // Thread the user's selected bible version so verse references inside
  // the commentary render in the chosen translation rather than NASB1995.
  const { bibleVersion } = useBibleVersion();

  // Fetch by-line explanation for the chapter
  const { data: byLineData, isLoading: isByLineLoading } = useBibleByLine(
    autoHighlight?.book_id || 0,
    autoHighlight?.chapter_number || 0,
    bibleVersion,
    { enabled: !!autoHighlight && visible }
  );

  // Parse the insight for the specific verses
  const insightText = useMemo(() => {
    if (!byLineData?.content || !autoHighlight) return null;

    return parseByLineExplanation(
      byLineData.content,
      '',
      autoHighlight.chapter_number,
      autoHighlight.start_verse,
      autoHighlight.end_verse
    );
  }, [byLineData, autoHighlight]);

  // Helper to animate open
  const animateOpen = () => {
    setInternalVisible(true);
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
    // This ensures the modal unmounts deterministically, fixing the double-click bug
    setTimeout(() => {
      setInternalVisible(false);
      setExpanded(true); // Reset expansion state
      expansionAnim.value = 1;
      hasTrackedOpen.current = false; // Reset tracking flag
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
      expansionAnim.value = 1;
      animateOpen();

      // Track analytics: AUTO_HIGHLIGHT_TOOLTIP_VIEWED (Task 4.7)
      // Only track once per tooltip open, not on re-renders
      if (!hasTrackedOpen.current && autoHighlight) {
        hasTrackedOpen.current = true;
        analytics.track(AnalyticsEvent.AUTO_HIGHLIGHT_TOOLTIP_VIEWED, {
          bookId: autoHighlight.book_id,
          chapterNumber: autoHighlight.chapter_number,
        });
      }
    } else if (internalVisible) {
      animateClose();
    }
    // biome-ignore lint/correctness/useExhaustiveDependencies: React Compiler handles memoization of animateOpen/animateClose
  }, [visible, internalVisible, expansionAnim, autoHighlight, animateOpen, animateClose]);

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

  // Keep refs for PanResponder closure
  const dismissRef = useRef(handleDismiss);
  const expandRef = useRef((val: boolean) => setExpanded(val));
  const isExpandedRef = useRef(expanded);

  useEffect(() => {
    dismissRef.current = handleDismiss;
    expandRef.current = setExpanded;
    isExpandedRef.current = expanded;
  });

  // Pan responder for swipe-to-dismiss AND expand
  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, gestureState) => {
        return Math.abs(gestureState.dy) > 5;
      },
      onPanResponderMove: (_, gestureState) => {
        // Only allow downward drag for sliding the whole modal
        if (gestureState.dy > 0) {
          slideAnim.setValue(gestureState.dy);
        }
      },
      onPanResponderRelease: (_, gestureState) => {
        // Swipe Up -> Expand (if not already)
        if (gestureState.dy < -50 && !isExpandedRef.current) {
          expandRef.current(true);
        }
        // Swipe Down -> Dismiss
        else if (gestureState.dy > 70) {
          dismissRef.current();
        }
        // Snap back if dragged down but not enough
        else if (gestureState.dy > 0) {
          Animated.spring(slideAnim, {
            toValue: 0,
            useNativeDriver: true,
            damping: 20,
            stiffness: 90,
          }).start();
        }
      },
    })
  ).current;

  // Animated style for expansion (Reanimated — runs on UI thread)
  // Fade in only — no maxHeight clamp. The old fixed-height inner ScrollView
  // trapped the analysis scroll (#9); the modal body now scrolls as one region.
  const insightAnimatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(expansionAnim.value, [0, 0.5, 1], [0, 0, 1]),
  }));

  // Don't render anything if we have no data (unless animating out, handled by internalVisible/Modal)
  if (!autoHighlight && !internalVisible) return null;
  if (!autoHighlight) return null;

  // Build verse reference
  const verseReference =
    autoHighlight.start_verse === autoHighlight.end_verse
      ? `${bookName || 'Bible'} ${autoHighlight.chapter_number}:${autoHighlight.start_verse}`
      : `${bookName || 'Bible'} ${autoHighlight.chapter_number}:${autoHighlight.start_verse}-${autoHighlight.end_verse}`;

  // Handle copy verse
  const handleCopy = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    const verseText = byLineData?.content
      ? extractVerseTextFromByLine(
          byLineData.content,
          autoHighlight.chapter_number,
          autoHighlight.start_verse,
          autoHighlight.end_verse
        )
      : undefined;

    if (!verseText) return;

    let payload = `${quoteScripture(verseText)}\\n\\n- ${verseReference}`;

    if (insightText) {
      // Strip markdown syntax for better readability in plain text
      const plainInsight = insightText
        .replace(/\*\*(.*?)\*\*/g, '$1') // Bold
        .replace(/\*(.*?)\*/g, '$1') // Italic
        .replace(/^###\s/gm, '') // H3 headers
        .replace(/^##\s/gm, '') // H2 headers
        .trim();

      payload += `\n\nAnalysis:\n${plainInsight}`;
    }

    await Clipboard.setStringAsync(payload);
    showToast('Copied to clipboard');

    // Show toast without closing modal
    onCopy?.();
  };

  // Handle share verse
  const handleShare = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    const verseText = byLineData?.content
      ? extractVerseTextFromByLine(
          byLineData.content,
          autoHighlight.chapter_number,
          autoHighlight.start_verse,
          autoHighlight.end_verse
        )
      : undefined;

    if (!verseText) return;

    let message = `${quoteScripture(verseText)}\n\n- ${verseReference}`;

    if (insightText) {
      // Strip markdown syntax for better readability in plain text share
      const plainInsight = insightText
        .replace(/\*\*(.*?)\*\*/g, '$1') // Bold
        .replace(/\*(.*?)\*/g, '$1') // Italic
        .replace(/^###\s/gm, '') // H3 headers
        .replace(/^##\s/gm, '') // H2 headers
        .trim();

      message += `\n\nAnalysis:\n${plainInsight}`;
    }

    await Share.share({
      message,
    });
  };

  // Handle add note
  const handleAddNote = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    animateClose(() => {
      onAddNote?.();
    });
  };

  const handleSave = () => {
    if (!isLoggedIn) {
      Alert.alert('Sign In Required', 'Please sign in to save highlights to your collection.', [
        { text: 'OK' },
      ]);
      return;
    }

    // Extract verse text for the highlight
    const verseText =
      byLineData?.content && autoHighlight
        ? extractVerseTextFromByLine(
            byLineData.content,
            autoHighlight.chapter_number,
            autoHighlight.start_verse,
            autoHighlight.end_verse
          )
        : undefined;

    onSaveAsUserHighlight(
      autoHighlight.theme_color,
      {
        start: autoHighlight.start_verse,
        end: autoHighlight.end_verse, // Use end_verse for multi-verse highlights
      },
      verseText || undefined
    );
    onSaveSuccess?.();
    handleDismiss();
  };

  const content = (
    <View style={styles.overlay} pointerEvents="box-none">
      {/* Animated Backdrop - Absolute positioned behind content */}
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
        <BlurredBackdrop />
        <Pressable style={StyleSheet.absoluteFill} onPress={handleDismiss} />
      </Animated.View>

      {/* Animated Modal Content */}
      <Animated.View
        style={[styles.container, { transform: [{ translateY: slideAnim }] }]}
        pointerEvents="auto"
      >
        {/* Header with pan responder for swipe */}
        <DrawerHeader
          title="Verse Insight"
          onClose={handleDismiss}
          panHandlers={panResponder.panHandlers}
        />

        {/* Content — single scroll region so the full analysis is reachable (#9). */}
        <View style={styles.contentContainer}>
          <ScrollView
            style={styles.scrollContainer}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.verseSection}>
              {/* Title with optional color indicator */}
              <View style={styles.titleRow}>
                <Text style={styles.title}>{autoHighlight.theme_name}</Text>
                {autoHighlight && (
                  <View style={styles.colorBadge}>
                    <View
                      style={[
                        styles.colorIndicator,
                        { backgroundColor: getHighlightColor(autoHighlight.theme_color, mode) },
                      ]}
                    />
                    <Text style={styles.colorText}>
                      {autoHighlight.theme_color.charAt(0).toUpperCase() +
                        autoHighlight.theme_color.slice(1)}
                    </Text>
                  </View>
                )}
              </View>

              <View style={styles.infoContainer}>
                <View style={styles.infoRow}>
                  <Text style={styles.label}>Verse Range:</Text>
                  <Text style={styles.value}>
                    {autoHighlight.start_verse === autoHighlight.end_verse
                      ? `Verse ${autoHighlight.start_verse}`
                      : `Verses ${autoHighlight.start_verse}-${autoHighlight.end_verse}`}
                  </Text>
                </View>
              </View>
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
                      No specific insight available for this verse.
                    </Text>
                  </View>
                )}
              </Reanimated.View>
            </View>
          </ScrollView>

          {/* Actions Footer */}
          <View style={styles.actionsContainer}>
            {/* Action Buttons Row */}
            <View style={styles.actionButtonsRow}>
              <DrawerActionButton icon="copy-outline" label="Copy" onPress={handleCopy} />

              <DrawerActionButton icon="share-outline" label="Share" onPress={handleShare} />

              {onAddNote && (
                <DrawerActionButton icon="create-outline" label="Note" onPress={handleAddNote} />
              )}
              {/* Signed out it stays visible but disabled; the note below explains why */}
              <DrawerActionButton
                icon="bookmark-outline"
                label="Save"
                onPress={handleSave}
                disabled={!isLoggedIn}
              />
            </View>

            {/* No sign-in flow here, so signed-out readers get a note instead of Save */}
            {!isLoggedIn && (
              <Text style={styles.loginPromptText}>
                Sign in to save this highlight to your collection
              </Text>
            )}
          </View>
        </View>
      </Animated.View>
    </View>
  );

  if (useModal) {
    return (
      <Modal
        supportedOrientations={MODAL_ORIENTATIONS}
        visible={internalVisible}
        transparent
        animationType="none"
        onRequestClose={handleDismiss}
      >
        {content}
      </Modal>
    );
  }

  // Non-modal rendering (Overlay)
  if (!internalVisible) return null;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {content}
    </View>
  );
}

/**
 * Creates all styles for AutoHighlightTooltip component
 * Returns both component styles and markdown styles in a single factory
 */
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
      ...StyleSheet.absoluteFill,
      // BlurredBackdrop draws the blur and dim inside it
    },
    container: {
      backgroundColor: colors.backgroundElevated,
      borderTopLeftRadius: shapeSpecs.drawerRadius,
      borderTopRightRadius: tooltipWidth ? 0 : shapeSpecs.drawerRadius,
      ...floatingEdge(colors, 'bottom'),
      maxHeight: '85%',
      width: tooltipWidth ?? '100%',
      paddingBottom: Math.max(bottomInset, drawerSpecs.bottomGap),
    },
    contentContainer: {
      paddingTop: drawerSpecs.titleToContent,
      flexShrink: 1,
    },
    verseSection: {
      paddingHorizontal: drawerSpecs.sidePadding,
    },
    scrollContainer: {
      flexShrink: 1, // Allow ScrollView to shrink to accommodate footer
    },
    title: {
      fontSize: fontSizes.heading2,
      fontWeight: fontWeights.semibold,
      color: colors.textPrimary,
      flex: 1,
    },
    titleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: drawerSpecs.labelToContent,
      gap: spacing.sm,
    },
    infoContainer: {
      marginBottom: 0,
    },
    infoRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      // No dividers inside drawers: the rows are set apart by their spacing
      paddingVertical: spacing.sm,
    },
    label: {
      fontSize: fontSizes.body,
      color: colors.textSecondary,
      fontWeight: fontWeights.regular,
    },
    value: {
      fontSize: fontSizes.body,
      color: colors.textPrimary,
      fontWeight: fontWeights.regular,
    },
    colorBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: 0,
      paddingVertical: 0,
      backgroundColor: 'transparent',
      borderRadius: 0,
      borderWidth: 0,
      borderColor: 'transparent',
    },
    colorIndicator: {
      width: 16,
      height: 16,
      borderRadius: radii.sm,
      borderWidth: 1,
      borderColor: colors.border,
    },
    colorText: {
      fontSize: fontSizes.bodySmall,
      color: colors.textPrimary,
      fontWeight: fontWeights.regular,
    },
    actionsContainer: {
      gap: controlSpecs.gap,
      paddingHorizontal: drawerSpecs.sidePadding,
      paddingTop: drawerSpecs.contentToActions,
      paddingBottom: 0,
      backgroundColor: colors.backgroundElevated,
    },
    actionButtonsRow: {
      flexDirection: 'row',
      justifyContent: 'space-around',
      gap: controlSpecs.gap,
    },
    // Text button: gold label and icon, no box
    loginPromptText: {
      fontSize: fontSizes.bodySmall,
      color: colors.textSecondary,
      textAlign: 'center',
    },
    insightContainer: {
      paddingHorizontal: drawerSpecs.sidePadding,
      paddingTop: drawerSpecs.sectionGap,
      flexShrink: 1,
      minHeight: 0,
    },
    analysisTitle: {
      // Small label: the box already shows this is the analysis
      fontSize: fontSizes.bodySmall,
      fontWeight: fontWeights.semibold,
      color: colors.textSecondary,
      marginBottom: drawerSpecs.labelToContent,
    },
    insightContentWrapper: {
      overflow: 'hidden',
      flexShrink: 1, // Allow wrapper to shrink
    },
    insightScroll: {
      // Slight dark tint over the drawer, no border
      backgroundColor: colors.backgroundTint,
      borderRadius: radii.lg,
    },
    insightScrollContent: {
      paddingTop: spacing.lg,
      // Each paragraph ends with an 8 margin, so 12 here looks the same as the 16 on top
      paddingBottom: spacing.md,
      paddingHorizontal: spacing.lg,
    },
    loadingContainer: {
      padding: spacing.lg,
      alignItems: 'center',
    },
    emptyInsightContainer: {
      padding: spacing.lg,
      alignItems: 'center',
      backgroundColor: colors.backgroundTint,
      borderRadius: radii.lg,
    },
    insightEmptyText: {
      fontSize: fontSizes.body,
      color: colors.textSecondary,
      textAlign: 'center',
    },
  });

  /**
   * Markdown Styles
   * Adapts standard markdown styling for the tooltip context (smaller fonts)
   */
  // Shared with the other verse drawers
  const markdownStyles = createDrawerMarkdownStyles(colors);

  return { styles, markdownStyles };
};
