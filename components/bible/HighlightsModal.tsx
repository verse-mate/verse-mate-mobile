/**
 * HighlightsModal Component
 *
 * Modal for viewing highlights for a specific Bible chapter.
 * Replaces the accordion-style expansion in the main highlights list.
 */

import { Animated, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurredBackdrop } from '@/components/ui/BlurredBackdrop';
import { DrawerHeader } from '@/components/ui/DrawerHeader';
import { Icon } from '@/components/ui/Icon';
import { MODAL_ORIENTATIONS } from '@/constants/modal';
import { useTheme } from '@/contexts/ThemeContext';
import type { Highlight } from '@/hooks/bible/use-highlights';
import { useDrawerMotion } from '@/hooks/use-drawer-motion';
import { useModalSideInsets } from '@/hooks/use-modal-side-insets';
import { floatingEdge } from '@/theme/recipes';
import {
  drawerSpecs,
  fontSizes,
  type getColors,
  getModalSpecs,
  iconSpecs,
  lineHeights,
  radii,
  spacing,
  type ThemeMode,
} from '@/theme/tokens';

/**
 * Props for HighlightsModal component
 */
export interface HighlightsModalProps {
  /** Whether modal is visible */
  visible: boolean;
  /** Book ID */
  bookId: number;
  /** Chapter number */
  chapterNumber: number;
  /** Book name for display */
  bookName: string;
  /** List of highlights for this chapter */
  highlights: Highlight[];
  /** Callback when modal is closed */
  onClose: () => void;
  /** Callback when highlight is pressed (navigation) */
  onHighlightPress: (bookId: number, chapterNumber: number) => void;
}

/**
 * Convert a number to Unicode superscript characters
 */
function toSuperscript(num: number): string {
  const superscriptMap: Record<string, string> = {
    '0': '⁰',
    '1': '¹',
    '2': '²',
    '3': '³',
    '4': '⁴',
    '5': '⁵',
    '6': '⁶',
    '7': '⁷',
    '8': '⁸',
    '9': '⁹',
  };

  return num
    .toString()
    .split('')
    .map((digit) => superscriptMap[digit] || digit)
    .join('');
}

/**
 * Format highlight text with verse numbers
 */
function formatHighlightWithVerseNumbers(highlight: Highlight): string {
  const { start_verse, end_verse, selected_text } = highlight;

  // If no selected_text, just show verse range
  if (!selected_text) {
    if (start_verse === end_verse) {
      return `Verse ${start_verse}`;
    }
    return `Verses ${start_verse}-${end_verse}`;
  }

  // Single verse - add superscript number at start
  if (start_verse === end_verse) {
    return `${toSuperscript(start_verse)}\u2009${selected_text}`;
  }

  // Multiple verses
  return `${toSuperscript(start_verse)}-${toSuperscript(end_verse)}\u2009${selected_text}`;
}

/**
 * HighlightsModal Component
 */
export function HighlightsModal({
  visible,
  bookId,
  chapterNumber,
  bookName,
  highlights,
  onClose,
  onHighlightPress,
}: HighlightsModalProps) {
  const { colors, mode } = useTheme();
  const insets = useSafeAreaInsets();
  const styles = createStyles(colors, mode, insets.bottom);
  const motion = useDrawerMotion(visible, onClose);
  const modalSideInsets = useModalSideInsets();

  if (!motion.mounted) return null;

  return (
    <Modal
      supportedOrientations={MODAL_ORIENTATIONS}
      visible
      animationType="none"
      transparent={true}
      onRequestClose={onClose}
    >
      <View style={[styles.modalContainer, modalSideInsets]}>
        <Animated.View style={[StyleSheet.absoluteFill, motion.backdropStyle]}>
          <Pressable style={styles.backdrop} onPress={onClose}>
            <BlurredBackdrop />
          </Pressable>
        </Animated.View>

        <Animated.View style={[styles.modalContent, motion.sheetStyle]}>
          <DrawerHeader
            title={`${bookName} ${chapterNumber}`}
            panHandlers={motion.panHandlers}
            onClose={onClose}
            closeTestID="close-button"
          />

          <ScrollView style={styles.scrollView} contentContainerStyle={styles.scrollContent}>
            {highlights.length === 0 ? (
              <View style={styles.emptyState}>
                <Text style={styles.emptyStateText}>No highlights found</Text>
              </View>
            ) : (
              <View>
                {highlights.map((highlight) => (
                  <Pressable
                    key={highlight.highlight_id}
                    style={({ pressed }) => [
                      styles.highlightItem,
                      pressed && styles.highlightItemPressed,
                    ]}
                    onPress={() => {
                      onHighlightPress(bookId, chapterNumber);
                      onClose();
                    }}
                    testID={`highlight-item-${highlight.highlight_id}`}
                  >
                    <Text style={styles.highlightText} numberOfLines={3} ellipsizeMode="tail">
                      {formatHighlightWithVerseNumbers(highlight)}
                    </Text>
                    <Icon
                      name="chevron-forward"
                      size={iconSpecs.chevronSize}
                      color={colors.textSecondary}
                    />
                  </Pressable>
                ))}
              </View>
            )}
          </ScrollView>
        </Animated.View>
      </View>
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
      height: modalSpecs.height,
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
    highlightItem: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.md,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
      minHeight: 60,
      backgroundColor: colors.background,
      borderRadius: radii.lg,
      marginBottom: spacing.sm,
    },
    highlightItemPressed: {
      backgroundColor: colors.backgroundElevated,
    },
    highlightText: {
      flex: 1,
      fontSize: fontSizes.body,
      color: colors.textPrimary,
      lineHeight: lineHeights.body,
      marginRight: spacing.md,
    },
    emptyState: {
      alignItems: 'center',
      paddingVertical: spacing.xxl,
    },
    emptyStateText: {
      fontSize: fontSizes.body,
      color: colors.textSecondary,
    },
  });
};
