/**
 * DictionaryModal Component
 *
 * Bottom sheet modal for displaying word definitions.
 * Uses a hybrid approach:
 * - First checks native OS dictionary (iOS UIReferenceLibraryViewController, Android ACTION_DEFINE)
 * - Falls back to embedded Strong's Concordance lexicon for Hebrew/Greek terms
 *
 * Features:
 * - Displays word, Strong's number (if applicable), and definition
 * - Option to open in native OS dictionary
 * - Theme-aware styling (light/dark mode)
 * - Loading state while fetching definitions
 * - Error handling for unavailable definitions
 *
 * @example
 * ```tsx
 * <DictionaryModal
 *   visible={showDictionary}
 *   word="love"
 *   onClose={() => setShowDictionary(false)}
 * />
 * ```
 */

import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurredBackdrop } from '@/components/ui/BlurredBackdrop';
import { DrawerHeader } from '@/components/ui/DrawerHeader';
import { Icon } from '@/components/ui/Icon';
import { Tappable } from '@/components/ui/Tappable';
import { MODAL_ORIENTATIONS } from '@/constants/modal';
import { useDrawerMotion } from '@/hooks/use-drawer-motion';
import { useElevatedTheme } from '@/hooks/use-elevated-theme';
import { useModalSideInsets } from '@/hooks/use-modal-side-insets';
import { useNativeDictionary } from '@/hooks/use-native-dictionary';
import { AnalyticsEvent, analytics } from '@/lib/analytics';
import { isValidStrongsNumber, lookup } from '@/services/lexicon-service';
import { getStrongsNumber, hasStrongsNumber } from '@/services/word-mapping-service';
import { floatingEdge } from '@/theme/recipes';
import {
  controlSpecs,
  drawerSpecs,
  fontSizes,
  fontWeights,
  type getColors,
  getModalSpecs,
  iconSizes,
  iconSpecs,
  lineHeights,
  pillSpecs,
  spacing,
  type ThemeMode,
  typography,
} from '@/theme/tokens';
import type { StrongsEntry } from '@/types/dictionary';

export interface DictionaryModalProps {
  /** Whether modal is visible */
  visible: boolean;
  /** Word to look up */
  word: string;
  /** Strong's number (if known from verse mapping) */
  strongsNumber?: string;
  /** Callback when modal is closed */
  onClose: () => void;
}

interface DictionaryState {
  loading: boolean;
  strongsEntry: StrongsEntry | null;
  strongsNum: string | null;
  hasNative: boolean;
  error: string | null;
}

/**
 * DictionaryModal Component
 *
 * Bottom sheet modal for word definitions with native dictionary integration.
 */
export function DictionaryModal({ visible, word, strongsNumber, onClose }: DictionaryModalProps) {
  const { colors, mode } = useElevatedTheme();
  const insets = useSafeAreaInsets();
  const styles = createStyles(colors, mode, insets.bottom);
  const { showDefinition, hasDefinition, isAvailable: nativeAvailable } = useNativeDictionary();

  const [state, setState] = useState<DictionaryState>({
    loading: true,
    strongsEntry: null,
    strongsNum: null,
    hasNative: false,
    error: null,
  });

  /**
   * Fetch definition data when word changes
   */
  useEffect(() => {
    if (!visible || !word) return;

    const fetchDefinitions = async () => {
      setState((prev) => ({ ...prev, loading: true, error: null }));

      try {
        // Determine Strong's number to look up
        let strongsNum = strongsNumber || null;

        // If no Strong's number provided, check word mapping
        if (!strongsNum && hasStrongsNumber(word)) {
          strongsNum = getStrongsNumber(word);
        }

        // If word looks like a Strong's number itself (e.g., "G26", "H430")
        if (!strongsNum && isValidStrongsNumber(word)) {
          strongsNum = word.toUpperCase();
        }

        // Look up Strong's entry if we have a number
        let strongsEntry: StrongsEntry | null = null;
        if (strongsNum) {
          const result = await lookup(strongsNum);
          if (result.found && result.entry) {
            strongsEntry = result.entry;

            // Track analytics: DICTIONARY_LOOKUP event on successful lookup
            const language = strongsNum.startsWith('G') ? 'greek' : 'hebrew';
            analytics.track(AnalyticsEvent.DICTIONARY_LOOKUP, {
              strongsNumber: strongsNum,
              language: language as 'greek' | 'hebrew',
            });
          }
        }

        // Check native dictionary availability
        let hasNative = false;
        if (nativeAvailable) {
          hasNative = await hasDefinition(word);
        }

        setState({
          loading: false,
          strongsEntry,
          strongsNum,
          hasNative,
          error: !strongsEntry && !hasNative ? 'No definition available' : null,
        });
      } catch {
        setState({
          loading: false,
          strongsEntry: null,
          strongsNum: null,
          hasNative: false,
          error: 'Failed to load definition',
        });
      }
    };

    fetchDefinitions();
  }, [visible, word, strongsNumber, nativeAvailable, hasDefinition]);

  /**
   * Handle close button press
   */
  // The drawer rises on the shared spring and leaves the same way
  const motion = useDrawerMotion(visible, onClose);
  const modalSideInsets = useModalSideInsets();

  const handleClose = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onClose();
  };

  /**
   * Handle "Open in Dictionary" button press
   */
  const handleOpenNative = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const shown = await showDefinition(word);
    if (shown) {
      // Optionally close modal after opening native dictionary
      // onClose();
    }
  };

  /**
   * Clean up word for display (capitalize first letter)
   */
  const displayWord = word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();

  if (!motion.mounted) return null;

  return (
    <Modal
      supportedOrientations={MODAL_ORIENTATIONS}
      visible
      animationType="none"
      transparent={true}
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={[styles.modalContainer, modalSideInsets]}
      >
        <Animated.View style={[StyleSheet.absoluteFill, motion.backdropStyle]}>
          <Pressable style={styles.backdrop} onPress={handleClose} testID="dictionary-backdrop">
            <BlurredBackdrop />
          </Pressable>
        </Animated.View>

        <Animated.View style={[styles.modalContent, motion.sheetStyle]}>
          <DrawerHeader
            title="Dictionary"
            panHandlers={motion.panHandlers}
            onClose={handleClose}
            closeTestID="dictionary-close-button"
          />

          <ScrollView style={styles.scrollView} contentContainerStyle={styles.scrollContent}>
            <Text selectable selectionColor={colors.selection} style={styles.wordTitle}>
              {displayWord}
            </Text>

            {/* Loading State */}
            {state.loading && (
              <View style={styles.loadingContainer}>
                <ActivityIndicator size="large" color={colors.goldText} />
                <Text style={styles.loadingText}>Looking up definition...</Text>
              </View>
            )}

            {/* Error State */}
            {!state.loading && state.error && !state.strongsEntry && !state.hasNative && (
              <View style={styles.errorContainer}>
                <Icon
                  name="alert-circle-outline"
                  size={iconSizes.dialog}
                  color={colors.textSecondary}
                />
                <Text style={styles.errorText}>{state.error}</Text>
              </View>
            )}

            {/* Strong's Definition */}
            {!state.loading && state.strongsEntry && (
              <View style={styles.section}>
                {/* Strong's number, original word (lemma) and definition */}
                <View style={styles.lemmaGroup}>
                  {state.strongsNum && (
                    <View style={styles.strongsBadge}>
                      <Text style={styles.strongsBadgeText}>{state.strongsNum}</Text>
                    </View>
                  )}
                  <Text selectable selectionColor={colors.selection} style={styles.lemmaText}>
                    {state.strongsEntry.lemma}
                  </Text>
                  <View style={styles.definitionBox}>
                    <Text
                      selectable
                      selectionColor={colors.selection}
                      style={styles.definitionText}
                    >
                      {state.strongsEntry.definition}
                    </Text>
                  </View>
                </View>

                {/* Derivation */}
                {state.strongsEntry.derivation && (
                  <View>
                    <Text style={styles.sectionLabel}>Derivation</Text>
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
                  <View>
                    <Text style={styles.sectionLabel}>KJV</Text>
                    <Text selectable selectionColor={colors.selection} style={styles.kjvText}>
                      {state.strongsEntry.kjvTranslation}
                    </Text>
                  </View>
                )}
              </View>
            )}

            {/* Native Dictionary Button */}
            {!state.loading && state.hasNative && (
              <Tappable
                style={[
                  styles.nativeDictionaryButton,
                  state.strongsEntry ? styles.nativeDictionaryButtonAfterContent : null,
                ]}
                onPress={handleOpenNative}
                testID="open-native-dictionary"
              >
                <Icon name="book" size={iconSizes.control} color={colors.goldText} />
                <Text style={styles.nativeDictionaryText}>
                  Open in {Platform.OS === 'ios' ? 'iOS' : 'System'} Dictionary
                </Text>
                <Icon
                  name="chevron-forward"
                  size={iconSpecs.chevronSize}
                  color={colors.textSecondary}
                />
              </Tappable>
            )}
          </ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const createStyles = (
  colors: ReturnType<typeof getColors>,
  mode: ThemeMode,
  bottomInset: number
) => {
  const modalSpecs = getModalSpecs(mode);

  return StyleSheet.create({
    modalContainer: {
      flex: 1,
      justifyContent: 'flex-end',
    },
    backdrop: {
      ...StyleSheet.absoluteFill,
      // BlurredBackdrop draws the blur and dim inside it
    },
    modalContent: {
      maxHeight: '70%',
      minHeight: 350,
      backgroundColor: modalSpecs.backgroundColor,
      borderTopLeftRadius: modalSpecs.borderTopLeftRadius,
      borderTopRightRadius: modalSpecs.borderTopRightRadius,
      ...floatingEdge(colors, 'bottom'),
      paddingBottom: Math.max(bottomInset, drawerSpecs.bottomGap),
    },
    scrollView: {
      flex: 1,
    },
    scrollContent: {
      paddingHorizontal: drawerSpecs.sidePadding,
      paddingTop: drawerSpecs.titleToContent,
    },
    wordTitle: {
      fontSize: fontSizes.heading2,
      fontWeight: fontWeights.semibold,
      color: colors.textPrimary,
      marginBottom: drawerSpecs.labelToContent,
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
    section: {
      gap: drawerSpecs.sectionGap,
    },
    lemmaGroup: {
      gap: drawerSpecs.labelToContent,
    },
    strongsBadge: {
      alignSelf: 'flex-start',
      backgroundColor: colors.gold,
      // A tag: the small pill
      height: pillSpecs.tag.height,
      paddingHorizontal: pillSpecs.tag.paddingHorizontal,
      justifyContent: 'center',
      borderRadius: pillSpecs.radius,
    },
    strongsBadgeText: {
      fontSize: fontSizes.caption,
      fontWeight: fontWeights.onGold,
      color: colors.onGold,
    },
    lemmaText: {
      fontSize: fontSizes.heading2,
      fontWeight: fontWeights.regular,
      color: colors.textPrimary,
    },
    definitionBox: {},
    definitionText: {
      fontSize: fontSizes.body,
      color: colors.textPrimary,
      lineHeight: lineHeights.body,
    },
    // The app's one section label, grey here because the drawer's title is already gold
    sectionLabel: {
      ...typography.label,
      fontWeight: fontWeights.semibold,
      color: colors.textSecondary,
      marginBottom: drawerSpecs.labelToContent,
    },
    derivationText: {
      fontSize: fontSizes.body,
      lineHeight: lineHeights.body,
      color: colors.textSecondary,
      fontStyle: 'italic',
    },
    kjvText: {
      fontSize: fontSizes.body,
      lineHeight: lineHeights.body,
      color: colors.textSecondary,
    },
    nativeDictionaryButton: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.lg,
      backgroundColor: colors.control,
      borderRadius: controlSpecs.radius,
      minHeight: controlSpecs.height,
      gap: spacing.md,
    },
    nativeDictionaryButtonAfterContent: {
      marginTop: drawerSpecs.contentToActions,
    },
    nativeDictionaryText: {
      flex: 1,
      fontSize: controlSpecs.labelFontSize,
      fontWeight: controlSpecs.labelFontWeight,
      color: colors.textPrimary,
    },
  });
};
