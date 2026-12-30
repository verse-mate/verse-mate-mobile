/**
 * WordDefinitionTooltip Component
 *
 * Bottom sheet modal for displaying word definitions on long press.
 * Styled similarly to VerseMateTooltip but shows dictionary content.
 *
 * Features:
 * - Shows word definition from Easton's Bible Dictionary or Strong's Concordance
 * - Source badge (Easton's or Strong's number)
 * - Definition in scrollable container
 * - Scripture references and See Also links (Easton's)
 * - Derivation and KJV translation (Strong's)
 * - Copy and Share buttons for the definition
 * - "Open in System Dictionary" button
 * - Swipe-down to dismiss
 */

import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Animated,
  Dimensions,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurredBackdrop } from '@/components/ui/BlurredBackdrop';
import { DrawerActionButton } from '@/components/ui/DrawerActionButton';
import { DrawerHeader } from '@/components/ui/DrawerHeader';
import { Icon } from '@/components/ui/Icon';
import { Tappable } from '@/components/ui/Tappable';
import { MODAL_ORIENTATIONS } from '@/constants/modal';
import { useToast } from '@/contexts/ToastContext';
import { useBibleVersion } from '@/hooks/use-bible-version';
import { useDeviceInfo } from '@/hooks/use-device-info';
import { type DrawerFrame, useDrawerFrame } from '@/hooks/use-drawer-frame';
import { useElevatedTheme } from '@/hooks/use-elevated-theme';
import { useModalSideInsets } from '@/hooks/use-modal-side-insets';
import { useNativeDictionary } from '@/hooks/use-native-dictionary';
import { lookupWord } from '@/services/dictionary-service';
import { floatingEdge } from '@/theme/recipes';
import {
  controlSpecs,
  drawerSpecs,
  fontSizes,
  fontWeights,
  type getColors,
  iconSizes,
  lineHeights,
  pillSpecs,
  radii,
  shapeSpecs,
  spacing,
  typography,
} from '@/theme/tokens';
import type { DictionaryResult, EastonEntry, StrongsEntry, WebsterEntry } from '@/types/dictionary';
import { WordChoiceChips } from './WordChoiceChips';

interface WordDefinitionTooltipProps {
  /** Whether modal is visible */
  visible: boolean;
  /** Word to look up */
  word: string;
  /** Book name for copy/share reference */
  bookName: string;
  /** Chapter number for copy/share reference */
  chapterNumber: number;
  /** Verse number for copy/share reference */
  verseNumber: number;
  /** Callback to close modal */
  onClose: () => void;
  /** Callback when word is copied (for showing toast) */
  onCopy?: () => void;
  /** Whether to use a system Modal (true) or a View overlay (false) */
  useModal?: boolean;
  /** Several words were selected for Define: show them as chips to switch between. */
  wordChoices?: string[];
  activeWordChoice?: number;
  onChooseWord?: (index: number) => void;
}

interface DefinitionState {
  loading: boolean;
  strongsEntry: StrongsEntry | null;
  strongsNum: string | null;
  eastonEntry: EastonEntry | null;
  websterEntry: WebsterEntry | null;
  source: DictionaryResult['source'] | null;
  hasNative: boolean;
  error: string | null;
}

/**
 * WordDefinitionTooltip Component
 *
 * Bottom sheet modal for word definitions with dictionary content.
 */
export function WordDefinitionTooltip({
  visible,
  word,
  bookName,
  chapterNumber,
  verseNumber,
  onClose,
  onCopy,
  useModal = true,
  wordChoices,
  activeWordChoice = 0,
  onChooseWord,
}: WordDefinitionTooltipProps) {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const { colors } = useElevatedTheme();
  const { bibleVersion } = useBibleVersion();
  const insets = useSafeAreaInsets();
  const { splitViewMode } = useDeviceInfo();
  const { showDefinition, hasDefinition, isAvailable: nativeAvailable } = useNativeDictionary();

  // Width and place: the one rule every drawer follows. In split view it covers the insights panel.
  const frame = useDrawerFrame({ overPanel: true });
  const modalSideInsets = useModalSideInsets();
  const tooltipWidth = frame.width;

  const styles = useMemo(
    () => createStyles(colors, insets.bottom, frame.width, frame.align),
    [colors, insets.bottom, frame.width, frame.align]
  );

  // Internal visibility state to keep Modal mounted during exit animation
  const [internalVisible, setInternalVisible] = useState(visible);

  // Definition state
  const [state, setState] = useState<DefinitionState>({
    loading: true,
    strongsEntry: null,
    strongsNum: null,
    eastonEntry: null,
    websterEntry: null,
    source: null,
    hasNative: false,
    error: null,
  });

  // Get screen height to start modal completely off-screen
  const screenHeight = Dimensions.get('window').height;

  // Animated values
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(screenHeight)).current;

  // Ref to store close timeout for cleanup
  const closeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Cleanup timeout on unmount
  useEffect(() => {
    return () => {
      if (closeTimeoutRef.current) {
        clearTimeout(closeTimeoutRef.current);
      }
    };
  }, []);

  // Stable ref for hasDefinition to avoid re-triggering the fetch effect
  const hasDefinitionRef = useRef(hasDefinition);
  hasDefinitionRef.current = hasDefinition;

  /**
   * Fetch definition data when word changes
   */
  useEffect(() => {
    if (!visible || !word) return;

    const fetchDefinitions = async () => {
      setState((prev) => ({ ...prev, loading: true, error: null }));

      try {
        // Use unified dictionary service for lookup
        const result = await lookupWord(word);

        // Check native dictionary availability (iOS only, or when no other source found)
        let hasNative = false;
        if (nativeAvailable && result.source === 'none' && Platform.OS !== 'ios') {
          hasNative = await hasDefinitionRef.current(word);
        }

        const hasDefinitionResult = result.source !== 'none' || hasNative;

        setState({
          loading: false,
          strongsEntry: result.strongsEntry ?? null,
          strongsNum: result.strongsNumber ?? null,
          eastonEntry: result.eastonEntry ?? null,
          websterEntry: result.websterEntry ?? null,
          source: result.source,
          hasNative,
          error: !hasDefinitionResult ? 'No definition available' : null,
        });
      } catch {
        setState({
          loading: false,
          strongsEntry: null,
          strongsNum: null,
          eastonEntry: null,
          websterEntry: null,
          source: null,
          hasNative: false,
          error: 'Failed to load definition',
        });
      }
    };

    fetchDefinitions();
  }, [visible, word, nativeAvailable]);

  // Helper to animate open
  const animateOpen = useCallback(() => {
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
  }, [backdropOpacity, slideAnim]);

  // Helper to animate close
  const animateClose = useCallback(
    (callback?: () => void) => {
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

      // Force cleanup after 150ms (store ref for cleanup on unmount)
      closeTimeoutRef.current = setTimeout(() => {
        setInternalVisible(false);
        if (callback) callback();
      }, 150);
    },
    [backdropOpacity, slideAnim, screenHeight]
  );

  // Watch for prop changes to trigger animations
  useEffect(() => {
    if (visible) {
      animateOpen();
    } else if (internalVisible) {
      animateClose();
    }
  }, [visible, internalVisible, animateOpen, animateClose]);

  // Handle explicit dismiss (user action)
  const handleDismiss = useCallback(() => {
    animateClose(() => {
      onClose();
    });
  }, [animateClose, onClose]);

  // Auto-close tooltip when switching to insight-only screen
  useEffect(() => {
    if (visible && splitViewMode === 'right-full') {
      handleDismiss();
    }
  }, [visible, splitViewMode, handleDismiss]);

  /**
   * Clean up word for display (capitalize first letter)
   */
  const displayWord = word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();

  /**
   * Get verse reference
   */
  // None when the word was looked up on its own (from the search), not from a verse
  const verseReference =
    bookName && verseNumber ? `${bookName} ${chapterNumber}:${verseNumber}` : null;

  /**
   * Build content for copy/share
   */
  const getShareContent = () => {
    let content = `"${displayWord}"`;

    if (state.source === 'easton' && state.eastonEntry) {
      content += `\nDefinition: ${state.eastonEntry.definition}`;
      if (state.eastonEntry.scriptureRefs?.length) {
        content += `\nReferences: ${state.eastonEntry.scriptureRefs.join(', ')}`;
      }
      content += "\n\n(Easton's Bible Dictionary)";
    } else if (state.source === 'webster' && state.websterEntry) {
      content += `\nDefinition: ${state.websterEntry.definition}`;
      content += "\n\n(Webster's 1913 Dictionary)";
    } else if (state.strongsNum && state.strongsEntry?.lemma) {
      content += ` (${state.strongsNum} - ${state.strongsEntry.lemma})`;
      if (state.strongsEntry?.definition) {
        content += `\nDefinition: ${state.strongsEntry.definition}`;
      }
    }

    if (verseReference) content += `\n\n- ${verseReference} (${bibleVersion})`;

    return content;
  };

  // Handle copy
  const handleCopy = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const payload = getShareContent();
    await Clipboard.setStringAsync(payload);
    showToast('Copied to clipboard');

    animateClose(() => {
      onCopy?.();
    });
  };

  // Handle share
  const handleShare = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const message = getShareContent();

    await Share.share({
      message,
      title: `${displayWord} - Word Definition`,
    });
  };

  // Handle open native dictionary
  const handleOpenNative = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await showDefinition(word);
  };

  // Keep refs for PanResponder closure
  const dismissRef = useRef(handleDismiss);
  useEffect(() => {
    dismissRef.current = handleDismiss;
  });

  // Pan responder for swipe-to-dismiss
  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, gestureState) => {
        return Math.abs(gestureState.dy) > 5;
      },
      onPanResponderMove: (_, gestureState) => {
        if (gestureState.dy > 0) {
          slideAnim.setValue(gestureState.dy);
        }
      },
      onPanResponderRelease: (_, gestureState) => {
        if (gestureState.dy > 70) {
          dismissRef.current();
        } else if (gestureState.dy > 0) {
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

  // Don't render if no word
  if (!word) return null;

  const content = (
    <View style={[styles.overlay, useModal && modalSideInsets]} pointerEvents="box-none">
      {/* Over a panel only that panel is blurred. In its own window the rest of the screen cannot
          be reached, so a tap there closes the drawer, like a tap on the blur. */}
      {useModal && frame.panelX !== undefined ? (
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={handleDismiss}
          accessibilityRole="button"
          accessibilityLabel={t('common.close')}
          testID="word-definition-outside"
        />
      ) : null}
      {/* Animated Backdrop */}
      <Animated.View
        style={[
          styles.backdrop,
          { opacity: backdropOpacity },
          frame.panelX !== undefined && tooltipWidth
            ? {
                left: frame.panelX,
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
        style={[
          styles.container,
          { transform: [{ translateY: slideAnim }] },
          !useModal && frame.panelX !== undefined && tooltipWidth
            ? { marginLeft: frame.panelX }
            : undefined,
        ]}
        pointerEvents="auto"
        testID="word-definition-tooltip"
      >
        {/* Header with pan responder for swipe */}
        <DrawerHeader
          title="Word Definition"
          onClose={handleDismiss}
          panHandlers={panResponder.panHandlers}
          closeTestID="word-definition-close-button"
        />
        {wordChoices && onChooseWord ? (
          <View style={styles.wordChoices}>
            <WordChoiceChips
              colors={colors}
              words={wordChoices}
              active={activeWordChoice}
              onChoose={onChooseWord}
              testID="word-definition-word-choices"
            />
          </View>
        ) : null}

        {/* Content */}
        <View style={styles.contentContainer}>
          {/* One scroll for the whole content, like Verse Insight: no box with its own scroll */}
          <ScrollView
            style={styles.scrollContainer}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            {/* Loading State */}
            {state.loading && (
              <View style={styles.loadingContainer}>
                <ActivityIndicator size="large" color={colors.goldText} />
                <Text style={styles.loadingText}>Looking up definition...</Text>
              </View>
            )}

            {/* Error State */}
            {!state.loading &&
              state.error &&
              !state.eastonEntry &&
              !state.strongsEntry &&
              !state.websterEntry &&
              !state.hasNative && (
                <View style={styles.errorContainer}>
                  <Icon
                    name="alert-circle-outline"
                    size={iconSizes.dialog}
                    color={colors.textSecondary}
                  />
                  <Text style={styles.errorText}>{state.error}</Text>
                </View>
              )}

            {/* Definition Content */}
            {!state.loading &&
              (state.eastonEntry ||
                state.strongsEntry ||
                state.websterEntry ||
                state.hasNative) && (
                <View>
                  {/* Word Title */}
                  <Text selectable selectionColor={colors.selection} style={styles.wordTitle}>
                    {displayWord}
                  </Text>

                  {/* Easton's Bible Dictionary Definition */}
                  {state.source === 'easton' && state.eastonEntry && (
                    <>
                      {/* Definition (scrollable) */}
                      <View style={styles.definitionScroll}>
                        <View style={styles.definitionBox}>
                          <Text
                            selectable
                            selectionColor={colors.selection}
                            style={styles.definitionText}
                          >
                            {state.eastonEntry.definition}
                          </Text>
                        </View>
                      </View>

                      {/* Scripture References (always visible below scroll) */}
                      {state.eastonEntry.scriptureRefs &&
                        state.eastonEntry.scriptureRefs.length > 0 && (
                          <View style={styles.refsContainer} testID="easton-scripture-refs">
                            <Text style={styles.refsLabel}>Scripture References</Text>
                            <Text
                              selectable
                              selectionColor={colors.selection}
                              style={styles.refsText}
                              numberOfLines={3}
                            >
                              {state.eastonEntry.scriptureRefs.join(', ')}
                            </Text>
                          </View>
                        )}

                      {/* See Also (always visible below scroll) */}
                      {state.eastonEntry.seeAlso && state.eastonEntry.seeAlso.length > 0 && (
                        <View style={styles.seeAlsoContainer} testID="easton-see-also">
                          <Text style={styles.seeAlsoLabel}>See Also</Text>
                          <View style={styles.seeAlsoChips}>
                            {state.eastonEntry.seeAlso.map((term) => (
                              <View key={term} style={styles.seeAlsoChip}>
                                <Text style={styles.seeAlsoChipText} numberOfLines={1}>
                                  {term}
                                </Text>
                              </View>
                            ))}
                          </View>
                        </View>
                      )}
                    </>
                  )}

                  {/* Strong's Definition */}
                  {state.source === 'strongs' && state.strongsEntry && (
                    <>
                      {/* Strong's Number Badge */}
                      {state.strongsNum && (
                        <View style={styles.strongsBadge}>
                          <Text style={styles.strongsBadgeText}>{state.strongsNum}</Text>
                        </View>
                      )}

                      {/* Original Word (Lemma) */}
                      <Text selectable selectionColor={colors.selection} style={styles.lemmaText}>
                        {state.strongsEntry.lemma}
                      </Text>

                      {/* Definition */}
                      <View style={styles.definitionScroll}>
                        <View style={styles.definitionBox}>
                          <Text
                            selectable
                            selectionColor={colors.selection}
                            style={styles.definitionText}
                          >
                            {state.strongsEntry.definition}
                          </Text>
                        </View>

                        {/* Derivation */}
                        {state.strongsEntry.derivation && (
                          <View style={styles.derivationContainer}>
                            <Text style={styles.derivationLabel}>Derivation</Text>
                            <Text
                              selectable
                              selectionColor={colors.selection}
                              style={styles.derivationText}
                            >
                              {state.strongsEntry.derivation}
                            </Text>
                          </View>
                        )}

                        {/* KJV Translation */}
                        {state.strongsEntry.kjvTranslation && (
                          <View style={styles.kjvContainer}>
                            <Text style={styles.kjvLabel}>KJV</Text>
                            <Text
                              selectable
                              selectionColor={colors.selection}
                              style={styles.kjvText}
                            >
                              {state.strongsEntry.kjvTranslation}
                            </Text>
                          </View>
                        )}
                      </View>
                    </>
                  )}

                  {/* Webster's Dictionary Definition */}
                  {state.source === 'webster' && state.websterEntry && (
                    <View style={styles.definitionScroll}>
                      <View style={styles.definitionBox}>
                        <Text
                          selectable
                          selectionColor={colors.selection}
                          style={styles.definitionText}
                        >
                          {state.websterEntry.definition}
                        </Text>
                      </View>
                    </View>
                  )}

                  {/* Verse Reference */}
                  {verseReference ? (
                    <Text
                      selectable
                      selectionColor={colors.selection}
                      style={styles.verseReference}
                    >
                      {verseReference}
                    </Text>
                  ) : null}
                </View>
              )}
          </ScrollView>

          {/* Actions Footer */}
          <View style={styles.actionsContainer}>
            {/* Action Buttons Row */}
            <View style={styles.actionButtonsRow}>
              <DrawerActionButton
                icon="copy-outline"
                label="Copy"
                onPress={handleCopy}
                accessibilityLabel="Copy definition"
                testID="word-definition-copy-button"
              />

              <DrawerActionButton
                icon="share-outline"
                label="Share"
                onPress={handleShare}
                accessibilityLabel="Share definition"
                testID="word-definition-share-button"
              />
            </View>

            {/* Open in System Dictionary Button */}
            {state.hasNative && (
              <Tappable
                style={[
                  styles.secondaryButton,
                  { flexDirection: 'row', gap: spacing.xs, justifyContent: 'center' },
                ]}
                onPress={handleOpenNative}
                testID="word-definition-native-button"
                accessibilityRole="button"
                accessibilityLabel={`Open in ${Platform.OS === 'ios' ? 'iOS' : 'System'} Dictionary`}
              >
                <Icon name="book-outline" size={iconSizes.control} color={colors.textPrimary} />
                <Text style={styles.secondaryButtonText}>
                  Open in {Platform.OS === 'ios' ? 'iOS' : 'System'} Dictionary
                </Text>
              </Tappable>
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
 * Creates all styles for WordDefinitionTooltip component
 */
const createStyles = (
  colors: ReturnType<typeof getColors>,
  bottomInset: number,
  tooltipWidth: DrawerFrame['width'],
  align: DrawerFrame['align']
) => {
  return StyleSheet.create({
    overlay: {
      flex: 1,
      justifyContent: 'flex-end',
      alignItems: align,
    },
    backdrop: {
      ...StyleSheet.absoluteFill,
      // BlurredBackdrop draws the blur and dim inside it
    },
    container: {
      backgroundColor: colors.backgroundElevated,
      borderTopLeftRadius: shapeSpecs.drawerRadius,
      // Square only where the drawer sits against the screen's right edge (split view)
      borderTopRightRadius: shapeSpecs.drawerRadius,
      ...floatingEdge(colors, 'bottom'),
      maxHeight: drawerSpecs.maxHeight,
      width: tooltipWidth ?? '100%',
      paddingBottom: Math.max(bottomInset, drawerSpecs.bottomGap),
    },
    contentContainer: {
      paddingTop: drawerSpecs.titleToContent,
      flexShrink: 1,
    },
    scrollContainer: {
      flexShrink: 1,
    },
    scrollContent: {
      paddingHorizontal: drawerSpecs.sidePadding,
    },
    wordChoices: {
      paddingHorizontal: drawerSpecs.sidePadding,
      paddingTop: drawerSpecs.titleToContent,
    },
    wordTitle: {
      fontSize: fontSizes.heading2,
      fontWeight: fontWeights.semibold,
      color: colors.textPrimary,
      // The definition is plain text under the word, not a box: a little more air than label-to-box
      marginBottom: spacing.md,
    },
    strongsBadge: {
      alignSelf: 'flex-start',
      backgroundColor: colors.gold,
      // A tag: the small pill
      height: pillSpecs.tag.height,
      paddingHorizontal: pillSpecs.tag.paddingHorizontal,
      justifyContent: 'center',
      borderRadius: pillSpecs.radius,
      marginBottom: spacing.md,
    },
    strongsBadgeText: {
      fontSize: fontSizes.caption,
      fontWeight: fontWeights.onGold,
      color: colors.onGold,
    },
    sourceBadge: {
      alignSelf: 'flex-start',
      backgroundColor: colors.border,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs,
      borderRadius: radii.lg,
      marginBottom: spacing.md,
    },
    sourceBadgeText: {
      fontSize: fontSizes.caption,
      fontWeight: fontWeights.semibold,
      color: colors.textSecondary,
    },
    refsContainer: {
      marginTop: spacing.sm,
    },
    refsLabel: {
      ...typography.label,
      fontWeight: fontWeights.semibold,
      color: colors.textSecondary,
      marginBottom: drawerSpecs.labelToContent,
    },
    refsText: {
      fontSize: fontSizes.bodySmall,
      color: colors.textSecondary,
      lineHeight: lineHeights.bodySmall,
    },
    seeAlsoContainer: {
      marginTop: spacing.md,
    },
    seeAlsoLabel: {
      ...typography.label,
      fontWeight: fontWeights.semibold,
      color: colors.textSecondary,
      marginBottom: drawerSpecs.labelToContent,
    },
    seeAlsoChips: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.xs,
    },
    seeAlsoChip: {
      backgroundColor: colors.background,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xs,
      borderRadius: radii.full,
      borderWidth: 1,
      borderColor: colors.border,
    },
    seeAlsoChipText: {
      fontSize: fontSizes.caption,
      color: colors.textSecondary,
    },
    lemmaText: {
      fontSize: fontSizes.heading2,
      fontWeight: fontWeights.regular,
      color: colors.textPrimary,
      marginBottom: spacing.md,
    },
    definitionScroll: {},
    definitionBox: {
      // The text sits on the drawer itself
      marginBottom: spacing.lg,
    },
    definitionText: {
      fontSize: fontSizes.body,
      color: colors.textPrimary,
      lineHeight: lineHeights.body,
    },
    derivationContainer: {
      marginBottom: spacing.sm,
    },
    derivationLabel: {
      ...typography.label,
      fontWeight: fontWeights.semibold,
      color: colors.textSecondary,
      marginBottom: drawerSpecs.labelToContent,
    },
    derivationText: {
      fontSize: fontSizes.bodySmall,
      color: colors.textSecondary,
      fontStyle: 'italic',
    },
    kjvContainer: {
      marginTop: spacing.sm,
    },
    kjvLabel: {
      ...typography.label,
      fontWeight: fontWeights.semibold,
      color: colors.textSecondary,
      marginBottom: drawerSpecs.labelToContent,
    },
    kjvText: {
      fontSize: fontSizes.bodySmall,
      color: colors.textSecondary,
    },
    verseReference: {
      fontSize: fontSizes.bodySmall,
      color: colors.textSecondary,
      fontStyle: 'italic',
    },
    loadingContainer: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: spacing.xxl,
      gap: spacing.md,
    },
    loadingText: {
      fontSize: fontSizes.body,
      color: colors.textSecondary,
    },
    errorContainer: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: spacing.xxl,
      gap: spacing.md,
    },
    errorText: {
      fontSize: fontSizes.body,
      color: colors.textSecondary,
      textAlign: 'center',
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
    secondaryButton: {
      // Button rule: grey fill, no outline
      backgroundColor: colors.control,
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.lg,
      borderRadius: controlSpecs.radius,
      minHeight: controlSpecs.height,
      alignItems: 'center',
      justifyContent: 'center',
    },
    secondaryButtonText: {
      color: colors.textPrimary,
      fontSize: controlSpecs.labelFontSize,
      fontWeight: controlSpecs.labelFontWeight,
    },
  });
};
