/**
 * TopicVerseTooltip Component
 *
 * Simplified tooltip for topic verse interactions.
 * Shows verse insight with basic actions (copy, share).
 *
 * Features:
 * - Shows verse reference as title
 * - Displays verse text and AI insight
 * - Always starts expanded (single verse only)
 * - Actions: Copy, Share
 * - Auth prompt for logged-out users (for future features)
 * - Swipe up to expand, swipe down to dismiss
 *
 * Based on VerseMateTooltip but simplified for topics.
 */

import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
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
import SignInModal from '@/components/bible/SignInModal';
import SignUpModal from '@/components/bible/SignUpModal';
import { BlurredBackdrop } from '@/components/ui/BlurredBackdrop';
import { DrawerActionButton } from '@/components/ui/DrawerActionButton';
import { DrawerHeader } from '@/components/ui/DrawerHeader';
import { createDrawerMarkdownStyles } from '@/components/ui/drawerMarkdownStyles';
import { VerseQuote } from '@/components/ui/VerseQuote';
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
import { parseByLineExplanation } from '@/utils/bible/parseByLineExplanation';
import { quoteScripture } from '@/utils/bible/quoteScripture';
import { generateChapterShareUrl } from '@/utils/sharing/generate-chapter-share-url';

/**
 * Minimum duration in seconds for tooltip reading to be tracked
 * Filters out accidental taps or brief views
 */
const TOOLTIP_DURATION_THRESHOLD_SECONDS = 3;

interface TopicVerseTooltipProps {
  /** Verse number */
  verseNumber: number;
  /** Book ID */
  bookId: number;
  /** Chapter number */
  chapterNumber: number;
  /** Book name for title */
  bookName: string;
  /** Verse text for display */
  verseText: string;
  /** Whether modal is visible */
  visible: boolean;
  /** Callback to close modal */
  onClose: () => void;
  /** Callback when verse is copied (for showing toast) */
  onCopy?: () => void;
  /** Whether user is logged in (for future features) */
  isLoggedIn: boolean;
  /** Whether to use a system Modal (true) or a View overlay (false) */
  useModal?: boolean;
}

/**
 * TopicVerseTooltip Component
 *
 * Simplified bottom sheet modal for topic verse interactions.
 */
export function TopicVerseTooltip({
  verseNumber,
  bookId,
  chapterNumber,
  bookName,
  verseText,
  visible,
  onClose,
  onCopy,
  // Kept for callers; this sheet has nothing to save, so sign-in state does not change it
  isLoggedIn: _isLoggedIn,
  useModal = true,
}: TopicVerseTooltipProps) {
  const { showToast } = useToast();
  const { colors } = useElevatedTheme();
  const insets = useSafeAreaInsets();
  const { isTablet, isLandscape, useSplitView, splitRatio, splitViewMode } = useDeviceInfo();
  const { width: windowWidth } = useWindowDimensions();

  // Calculate dynamic width for tooltip positioning (same as VerseMateTooltip)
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

  // Always start expanded for single verse
  const [expanded, setExpanded] = useState(true);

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

  // Active translation drives verse injection inside the commentary.
  const { bibleVersion } = useBibleVersion();

  // Fetch by-line explanation for the chapter
  const { data: byLineData, isLoading: isByLineLoading } = useBibleByLine(
    bookId,
    chapterNumber,
    bibleVersion,
    { enabled: !!verseNumber && visible }
  );

  // Parse the insight for the specific verse
  const insightText = useMemo(() => {
    if (!byLineData?.content || !verseNumber) return null;

    return parseByLineExplanation(byLineData.content, '', chapterNumber, verseNumber, verseNumber);
  }, [byLineData, chapterNumber, verseNumber]);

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
    if (openTimestampRef.current && verseNumber) {
      const durationMs = Date.now() - openTimestampRef.current;
      const durationSeconds = Math.floor(durationMs / 1000);

      // Only track if tooltip was open for >= 3 seconds (filter accidental taps)
      if (durationSeconds >= TOOLTIP_DURATION_THRESHOLD_SECONDS) {
        analytics.track(AnalyticsEvent.TOOLTIP_READING_DURATION, {
          duration_seconds: durationSeconds,
          bookId,
          chapterNumber,
          verseNumber,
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
      // Always start expanded for single verse
      setExpanded(true);
      expansionAnim.value = 1; // Set immediately without animation
      animateOpen();

      // Track analytics: TOPIC_VERSE_TOOLTIP_OPENED
      if (!hasTrackedOpen.current && verseNumber) {
        hasTrackedOpen.current = true;
        analytics.track(AnalyticsEvent.VERSEMATE_TOOLTIP_OPENED, {
          bookId,
          chapterNumber,
          verseNumber,
          source: 'topic_verse',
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
    verseNumber,
  ]);

  // Handle explicit dismiss (user action)
  const handleDismiss = () => {
    animateClose(() => {
      onClose();
    });
  };

  // Auto-close tooltip when switching to insight-only screen (right-full mode)
  useEffect(() => {
    if (visible && splitViewMode === 'right-full') {
      handleDismiss();
    }
    // biome-ignore lint/correctness/useExhaustiveDependencies: React Compiler handles memoization of handleDismiss
  }, [visible, splitViewMode, handleDismiss]);

  // Build verse reference title
  const verseReference = `${bookName} ${chapterNumber}:${verseNumber}`;

  // Helper to get share content
  const getShareContent = () => {
    let content = `${quoteScripture(verseText)}\n\n- ${verseReference}`;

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
    showToast('Copied to clipboard');

    // Show toast without closing modal
    onCopy?.();
  };

  // Handle share verse
  const handleShare = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (!verseText) return;

    const message = getShareContent();

    let url: string | undefined;
    try {
      url = generateChapterShareUrl(bookId, chapterNumber);
    } catch {}

    await Share.share({
      message,
      url, // iOS only
      title: verseReference, // Android dialog title
    });
    // Don't dismiss - user might want to do more actions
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

  // Pan responder for swipe-to-dismiss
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
        // Swipe Down -> Dismiss
        if (gestureState.dy > 70) {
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

  // Don't render anything if we have no data
  if (!verseNumber && !internalVisible) return null;
  if (!verseNumber) return null;

  const content = (
    /* Main Container - positions content at bottom */
    <View key={`tooltip-${useModal}`} style={styles.overlay} pointerEvents="box-none">
      {/* Animated Backdrop */}
      <Animated.View
        style={[
          styles.backdrop,
          { opacity: backdropOpacity },
          // Constrain backdrop to right panel only in split view mode (left panel should stay visible)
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
              {/* Title */}
              <Text style={styles.title}>{verseReference}</Text>

              {/* Verse Text */}
              {verseText && (
                <VerseQuote>{quoteScripture(verseText, '\u201C', '\u201D')}</VerseQuote>
              )}
            </View>

            {/* Insight Section (Always Expandable) */}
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
            </View>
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
        {!authModalType && content}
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
 * Creates all styles for TopicVerseTooltip component
 */
const createStyles = (
  colors: ReturnType<typeof getColors>,
  bottomInset: number,
  _isTablet: boolean,
  _isLandscape: boolean,
  useSplitView: boolean,
  tooltipWidth?: number
) => {
  const styles = StyleSheet.create({
    overlay: {
      flex: 1,
      justifyContent: 'flex-end',
      // Center align for tablet portrait, right align for split view, stretch for mobile
      alignItems: tooltipWidth ? (useSplitView ? 'flex-end' : 'center') : 'stretch',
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
      maxHeight: '95%',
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
      flexShrink: 1,
    },
    title: {
      fontSize: fontSizes.heading2,
      fontWeight: fontWeights.semibold,
      color: colors.textPrimary,
      marginBottom: drawerSpecs.labelToContent,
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
      flexShrink: 1,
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

  // Shared with the other verse drawers
  const markdownStyles = createDrawerMarkdownStyles(colors);

  return { styles, markdownStyles };
};
