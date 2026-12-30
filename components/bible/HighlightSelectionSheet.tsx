/**
 * HighlightSelectionSheet Component
 *
 * Bottom sheet modal for creating a new highlight after text selection.
 * Displays color picker and additional quick actions.
 *
 * Features:
 * - Verse range label at top (e.g., "Verses 1-5" or "Verse 2")
 * - Colour picker; tapping a colour highlights the chosen scope
 * - Scope, for words selected in the text: just those words, the whole verse, or every place the
 *   words occur in the book ("Highlight all", Andy 2026-11-01: a study method for repeated words
 *   and phrases, like "I am" in John)
 * - Copy, Share and Note for the selected words, the same actions as the selection menu's (Andy
 *   lists them here too, repeats and all). They used to be placeholders that did nothing.
 * - Slides up from bottom with backdrop
 * - Haptic feedback on color selection
 * - Closes on backdrop tap or after successful highlight creation
 *
 * @see Spec: .agent-os/specs/2025-11-06-highlight-feature/spec.md (lines 54-63)
 * @see Visual: .agent-os/specs/2025-11-06-highlight-feature/planning/visuals/selected-text-popup.png
 * @see Pattern: components/bible/NotesModal.tsx
 *
 * @example
 * ```tsx
 * <HighlightSelectionSheet
 *   visible={isVisible}
 *   verseRange={{ start: 1, end: 5 }}
 *   onColorSelect={(color) => handleCreateHighlight(color)}
 *   onClose={handleClose}
 * />
 * ```
 */

import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useState } from 'react';
import {
  Animated,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { HighlightColorPicker } from '@/components/bible/HighlightColorPicker';
import { BlurredBackdrop } from '@/components/ui/BlurredBackdrop';
import { DrawerActionButton } from '@/components/ui/DrawerActionButton';
import { DrawerHeader } from '@/components/ui/DrawerHeader';
import { DrawerWideButton } from '@/components/ui/DrawerWideButton';
import type { IconName } from '@/components/ui/Icon';
import { SwitcherIndicator, SwitcherLabel, useSwitcherSlide } from '@/components/ui/SwitcherSlide';
import { Tappable } from '@/components/ui/Tappable';
import type { HighlightColor } from '@/constants/highlight-colors';
import { MODAL_ORIENTATIONS } from '@/constants/modal';
import { useDeviceInfo } from '@/hooks/use-device-info';
import { useDrawerMotion } from '@/hooks/use-drawer-motion';
import { useElevatedTheme } from '@/hooks/use-elevated-theme';
import { useModalSideInsets } from '@/hooks/use-modal-side-insets';
import { floatingEdge } from '@/theme/recipes';
import {
  controlSpecs,
  drawerSpecs,
  fontSizes,
  fontWeights,
  type getColors,
  getModalSpecs,
  labelWeightOf,
  pillSpecs,
  spacing,
  type ThemeMode,
  typography,
} from '@/theme/tokens';
import { animateNextLayout } from '@/utils/animate-next-layout';

/**
 * Verse range for the highlight selection
 */
export interface VerseRange {
  /** Starting verse number */
  start: number;
  /** Ending verse number (same as start for single verse) */
  end: number;
  /** Offset into the start verse's text where a word-level highlight begins. */
  startChar?: number;
  /** Offset into the end verse's text where it ends (exclusive). */
  endChar?: number;
}

/**
 * What a colour applies to: the selected words, the verses they are in, or every place those words
 * occur in the book.
 */
export type HighlightScope = 'selection' | 'verse' | 'book';

type IoniconName = IconName;

/** Longest selection "Highlight all" is offered for: a word or a phrase, not a sentence. */
const HIGHLIGHT_ALL_MAX_WORDS = 6;

/**
 * The scopes the sheet offers, in order. None when there is nothing to choose: a whole-verse
 * selection can only highlight its verses.
 */
export function highlightScopes({
  verseRange,
  text,
  canHighlightAll,
}: {
  verseRange: VerseRange;
  text?: string;
  canHighlightAll: boolean;
}): HighlightScope[] {
  const words = text?.trim().split(/\s+/).filter(Boolean) ?? [];
  const isWords = verseRange.startChar !== undefined && verseRange.endChar !== undefined;
  if (!isWords) return [];
  const scopes: HighlightScope[] = ['selection', 'verse'];
  if (
    canHighlightAll &&
    verseRange.start === verseRange.end &&
    words.length > 0 &&
    words.length <= HIGHLIGHT_ALL_MAX_WORDS
  ) {
    scopes.push('book');
  }
  return scopes;
}

/** The selection menu's own Copy / Share / Note, offered again in the sheet. */
export interface HighlightSheetActions {
  copy?: () => void;
  share?: () => void;
  note?: () => void;
  /** Present when the selection touches existing highlights: removes them (web has a delete). */
  remove?: () => void;
}

/**
 * Props for HighlightSelectionSheet component
 */
export interface HighlightSelectionSheetProps {
  /** Whether modal is visible */
  visible: boolean;
  /** Verse range being highlighted */
  verseRange: VerseRange;
  /** The selected words, for the "Highlight all" description. */
  text?: string;
  /** Book name, for the "All in John" label. */
  bookName?: string;
  /** Offer "Highlight all": every place the selected words occur in the book. */
  canHighlightAll?: boolean;
  /** A colour was chosen for this scope. */
  onColorSelect: (color: HighlightColor, scope: HighlightScope) => void;
  /** Copy / Share / Note for the selection; a row shows for each one given. */
  actions?: HighlightSheetActions;
  /**
   * With "All in John" picked, the remove row removes every highlight of the selected words in
   * the book instead of the ones the selection touches (Andy, 2026-11-02).
   */
  onRemoveAllInBook?: () => void;
  /** Callback when modal is closed */
  onClose: () => void;
  /** Whether to use a system Modal (true) or a View overlay (false) */
  useModal?: boolean;
}

/**
 * HighlightSelectionSheet Component
 *
 * Bottom sheet for creating new highlights with color selection and quick actions.
 */
export function HighlightSelectionSheet({
  visible,
  verseRange,
  text,
  bookName,
  canHighlightAll = false,
  actions,
  onRemoveAllInBook,
  onColorSelect,
  onClose,
  useModal = true,
}: HighlightSelectionSheetProps) {
  const scopes = highlightScopes({ verseRange, text, canHighlightAll });
  const [scope, setScope] = useState<HighlightScope>('selection');
  // Every opening starts on the selected words, whatever the last one chose.
  useEffect(() => {
    if (visible) setScope('selection');
  }, [visible]);
  const activeScope: HighlightScope = scopes.length === 0 ? 'verse' : scope;
  // The gold pill slides between the scope tabs
  const scopeSlide = useSwitcherSlide(Math.max(0, scopes.indexOf(activeScope)), scopes.length);
  const { colors, mode } = useElevatedTheme();
  const { useSplitView, splitRatio, splitViewMode } = useDeviceInfo();
  const { width: windowWidth } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  // Calculate dynamic right panel width if in split view (and right panel is visible)
  const rightPanelWidth =
    useSplitView && splitViewMode !== 'left-full' ? windowWidth * (1 - splitRatio) : undefined;

  const styles = useMemo(
    () => createStyles(colors, mode, insets.bottom, rightPanelWidth),
    [colors, mode, insets.bottom, rightPanelWidth]
  );

  /**
   * Format verse range for display
   * Single verse: "Verse 2"
   * Multiple verses: "Verses 1-5"
   */
  const verseRangeLabel =
    verseRange.start === verseRange.end
      ? `Verse ${verseRange.start}`
      : `Verses ${verseRange.start}-${verseRange.end}`;

  /**
   * Handle color selection
   */
  const handleColorSelect = async (color: HighlightColor) => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onColorSelect(color, activeScope);
  };

  /** Close the sheet, then act: Note opens the notes sheet, which must not stack on this one. */
  const handleAction = async (action: () => void) => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onClose();
    action();
  };

  // The same buttons as Verse Insight: Copy, Share and Note side by side with stacked icons, and
  // the one that removes as a wide red-labelled button under them.
  const actionButtons: { key: 'copy' | 'share' | 'note'; label: string; icon: IoniconName }[] = [
    { key: 'copy', label: 'Copy', icon: 'copy-outline' },
    { key: 'share', label: 'Share', icon: 'share-outline' },
    { key: 'note', label: 'Note', icon: 'create-outline' },
  ];

  const scopeLabel = (value: HighlightScope) => {
    if (value === 'selection') return 'Selection';
    if (value === 'verse')
      return verseRange.start === verseRange.end ? 'Whole verse' : 'Whole verses';
    return bookName ? `All in ${bookName}` : 'All in book';
  };

  // "All in John" + remove = every highlight of these words in the book. It shows even when the
  // selection itself is not highlighted: the point is the other places.
  const removeAllInBook = activeScope === 'book' ? onRemoveAllInBook : undefined;
  const rowActions: HighlightSheetActions | undefined = removeAllInBook
    ? { ...actions, remove: removeAllInBook }
    : actions;
  const rowLabel = (key: keyof HighlightSheetActions, label: string) =>
    key === 'remove' && removeAllInBook ? `Remove ${scopeLabel('book')}` : label;

  /**
   * "All in <book>" adds a hint line and a remove button. Going to or from it, the drawer slides
   * to its new height and those two fade in or out, instead of everything jumping.
   */
  const selectScope = (value: HighlightScope) => {
    if ((value === 'book') !== (activeScope === 'book')) animateNextLayout();
    setScope(value);
  };

  const hasActionRow = actionButtons.some(({ key }) => rowActions?.[key]);
  const removeAction = rowActions?.remove;

  // The drawer rises on the shared spring and leaves the same way
  const motion = useDrawerMotion(visible, onClose);
  const modalSideInsets = useModalSideInsets();

  /**
   * Handle backdrop press with haptic feedback
   */
  const handleBackdropPress = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onClose();
  };

  const content = (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={[styles.modalContainer, useModal && modalSideInsets]}
      pointerEvents="box-none"
    >
      <Animated.View
        style={[StyleSheet.absoluteFill, motion.backdropStyle]}
        pointerEvents="box-none"
      >
        <Pressable
          style={[
            styles.backdrop,
            // Constrain backdrop to right panel in split view mode
            !useModal && rightPanelWidth
              ? {
                  left: windowWidth - rightPanelWidth,
                  width: rightPanelWidth,
                }
              : undefined,
          ]}
          onPress={handleBackdropPress}
          testID="backdrop"
          pointerEvents="auto"
        >
          <BlurredBackdrop />
        </Pressable>
      </Animated.View>

      <Animated.View style={[styles.modalContent, motion.sheetStyle]}>
        <DrawerHeader
          title={verseRangeLabel}
          panHandlers={motion.panHandlers}
          onClose={handleBackdropPress}
          closeTestID="close-button"
        />

        <ScrollView style={styles.scrollView} contentContainerStyle={styles.scrollContent}>
          {scopes.length > 0 ? (
            <View style={styles.section}>
              <View style={styles.scopeRow} accessibilityRole="radiogroup">
                <SwitcherIndicator slide={scopeSlide} color={colors.gold} />
                {scopes.map((value, index) => {
                  const selected = value === activeScope;
                  return (
                    <Tappable
                      key={value}
                      style={[
                        styles.scopeOption,
                        selected && !scopeSlide.ready && styles.scopeOptionSelected,
                      ]}
                      onPress={() => selectScope(value)}
                      onLayout={scopeSlide.onTabLayout(index)}
                      accessibilityRole="radio"
                      accessibilityState={{ selected }}
                      testID={`highlight-scope-${value}`}
                    >
                      <SwitcherLabel
                        slide={scopeSlide}
                        index={index}
                        activeColor={colors.onGold}
                        inactiveColor={colors.textPrimary}
                        style={[styles.scopeText, selected && styles.scopeTextSelected]}
                        numberOfLines={1}
                      >
                        {scopeLabel(value)}
                      </SwitcherLabel>
                    </Tappable>
                  );
                })}
              </View>
              {activeScope === 'book' && text ? (
                <Text style={styles.scopeHint} testID="highlight-scope-hint">
                  {`Highlights every \u201C${text.trim()}\u201D in ${bookName ?? 'this book'}`}
                </Text>
              ) : null}
            </View>
          ) : null}

          <View>
            <Text style={styles.sectionTitle}>
              {activeScope === 'verse' && scopes.length === 0 ? 'Highlight verse' : 'Highlight'}
            </Text>

            {/* No colour ticked: nothing is highlighted until one is tapped. */}
            <HighlightColorPicker onColorSelect={handleColorSelect} />
          </View>
        </ScrollView>

        {/* At the bottom of the sheet, outside the scrolling colour area (Sebastian). */}
        {rowActions || onRemoveAllInBook ? (
          <View style={styles.quickActions} testID="highlight-actions">
            {hasActionRow ? (
              <View style={styles.quickActionRow}>
                {actionButtons.map(({ key, label, icon }) => {
                  const action = rowActions?.[key];
                  if (!action) return null;
                  return (
                    <DrawerActionButton
                      key={key}
                      icon={icon}
                      label={label}
                      onPress={() => handleAction(action)}
                      testID={`highlight-action-${key}`}
                    />
                  );
                })}
              </View>
            ) : null}
            {/* "Remove All in John" comes and goes with the scope */}
            {removeAction ? (
              <View style={hasActionRow ? styles.quickActionBelow : styles.quickActionAlone}>
                <DrawerWideButton
                  icon="trash-outline"
                  label={rowLabel('remove', 'Remove Highlight')}
                  onPress={() => handleAction(removeAction)}
                  destructive
                  testID="highlight-action-remove"
                />
              </View>
            ) : null}
          </View>
        ) : null}
      </Animated.View>
    </KeyboardAvoidingView>
  );

  // Stays mounted while it animates out
  if (!motion.mounted) return null;

  if (useModal) {
    return (
      <Modal
        supportedOrientations={MODAL_ORIENTATIONS}
        visible
        animationType="none"
        transparent={true}
        onRequestClose={onClose}
      >
        {content}
      </Modal>
    );
  }

  // Non-modal rendering (Overlay)

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {content}
    </View>
  );
}

const createStyles = (
  colors: ReturnType<typeof getColors>,
  mode: ThemeMode,
  bottomInset: number,
  rightPanelWidth?: number
) => {
  const modalSpecs = getModalSpecs(mode);

  return StyleSheet.create({
    modalContainer: {
      flex: 1,
      justifyContent: 'flex-end',
      alignItems: rightPanelWidth ? 'flex-end' : undefined, // Align to right if split view
    },
    backdrop: {
      ...StyleSheet.absoluteFill,
      // BlurredBackdrop draws the blur and dim inside it
    },
    modalContent: {
      // As tall as its content (capped), so Copy / Share / Note at the bottom sit just under the
      // colours rather than a screen-height away from them.
      maxHeight: modalSpecs.height,
      width: rightPanelWidth ?? '100%', // Use dynamic width or full width
      backgroundColor: modalSpecs.backgroundColor,
      borderTopLeftRadius: modalSpecs.borderTopLeftRadius,
      borderTopRightRadius: modalSpecs.borderTopRightRadius, // Both top corners stay round, over a panel too
      ...floatingEdge(colors, 'bottom'),
      paddingBottom: Math.max(bottomInset, drawerSpecs.bottomGap),
    },
    scrollView: {
      flexGrow: 0,
      flexShrink: 1,
    },
    scrollContent: {
      paddingHorizontal: drawerSpecs.sidePadding,
      paddingTop: drawerSpecs.titleToContent,
    },
    section: {
      marginBottom: drawerSpecs.sectionGap,
    },
    // The app's one section label, grey here because the drawer's title is already gold
    sectionTitle: {
      ...typography.label,
      fontWeight: fontWeights.semibold,
      color: colors.textSecondary,
      marginBottom: drawerSpecs.labelToContent,
    },
    // Tab switcher: the same track and gold selected tab as every other switcher
    scopeRow: {
      flexDirection: 'row',
      height: pillSpecs.switcher.height,
      padding: pillSpecs.switcher.inset,
      gap: pillSpecs.switcher.inset,
      borderRadius: pillSpecs.radius,
      backgroundColor: colors.control,
    },
    scopeOption: {
      flex: 1,
      height: pillSpecs.switcher.tabHeight,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.xs,
      borderRadius: pillSpecs.radius,
    },
    scopeOptionSelected: {
      backgroundColor: colors.gold,
    },
    scopeText: {
      fontSize: pillSpecs.switcher.labelFontSize,
      fontWeight: labelWeightOf(colors),
      color: colors.textPrimary,
    },
    scopeTextSelected: {
      color: colors.onGold,
      fontWeight: fontWeights.onGold,
    },
    quickActions: {
      paddingHorizontal: drawerSpecs.sidePadding,
    },
    quickActionRow: {
      flexDirection: 'row',
      gap: controlSpecs.gap,
      paddingTop: drawerSpecs.contentToActions,
    },
    // The gap above the wide button belongs to it, so it comes and goes with the button
    quickActionBelow: {
      paddingTop: controlSpecs.gap,
    },
    // With no Copy / Share / Note row above it, the wide button takes the content-to-buttons gap
    quickActionAlone: {
      paddingTop: drawerSpecs.contentToActions,
    },
    scopeHint: {
      paddingTop: spacing.sm,
      fontSize: fontSizes.caption,
      color: colors.textTertiary,
    },
  });
};
