/**
 * HighlightEditMenu Component
 *
 * Bottom drawer for an existing highlight: change its colour or delete it. Opens from
 * Verse Insight's Color button.
 *
 * It follows the drawer rule (handle, gold title, close button, no dividers) like every other
 * drawer. It used to be a card floating in the middle of the screen, the only one in the app.
 *
 * Features:
 * - Colour picker with the current colour ticked
 * - Red "Delete Highlight" button under it
 * - Haptic feedback on colour change and delete
 * - Closes on backdrop tap, on the close button, or after an action completes
 *
 * @see Spec: .agent-os/specs/2025-11-06-highlight-feature/spec.md (lines 65-75)
 *
 * @example
 * ```tsx
 * <HighlightEditMenu
 *   visible={isVisible}
 *   currentColor="green"
 *   onColorChange={(color) => handleUpdateColor(color)}
 *   onDelete={handleDeleteHighlight}
 *   onClose={handleClose}
 * />
 * ```
 */

import * as Haptics from 'expo-haptics';
import { useMemo } from 'react';
import {
  Animated,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { HighlightColorPicker } from '@/components/bible/HighlightColorPicker';
import { BlurredBackdrop } from '@/components/ui/BlurredBackdrop';
import { DrawerHeader } from '@/components/ui/DrawerHeader';
import { DrawerWideButton } from '@/components/ui/DrawerWideButton';
import type { HighlightColor } from '@/constants/highlight-colors';
import { MODAL_ORIENTATIONS } from '@/constants/modal';
import { useDeviceInfo } from '@/hooks/use-device-info';
import { useDrawerMotion } from '@/hooks/use-drawer-motion';
import { useElevatedTheme } from '@/hooks/use-elevated-theme';
import { useModalSideInsets } from '@/hooks/use-modal-side-insets';
import { floatingEdge } from '@/theme/recipes';
import { drawerSpecs, getModalSpecs, type ThemeMode } from '@/theme/tokens';

/**
 * Props for HighlightEditMenu component
 */
export interface HighlightEditMenuProps {
  /** Whether modal is visible */
  visible: boolean;
  /** Current highlight color */
  currentColor: HighlightColor;
  /** Callback when color is changed */
  onColorChange: (color: HighlightColor) => void;
  /** Callback when delete is requested */
  onDelete: () => void;
  /** Callback when modal is closed */
  onClose: () => void;
  /** Whether to use a system Modal (true) or a View overlay (false) */
  useModal?: boolean;
}

/**
 * HighlightEditMenu Component
 *
 * Bottom drawer for editing an existing highlight: colour picker and delete.
 */
export function HighlightEditMenu({
  visible,
  currentColor,
  onColorChange,
  onDelete,
  onClose,
  useModal = true,
}: HighlightEditMenuProps) {
  const { mode } = useElevatedTheme();
  const { useSplitView, splitRatio, splitViewMode } = useDeviceInfo();
  const { width: windowWidth } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  // In split view the drawer sits over the right panel only
  const rightPanelWidth =
    useSplitView && splitViewMode !== 'left-full' ? windowWidth * (1 - splitRatio) : undefined;

  const styles = useMemo(
    () => createStyles(mode, insets.bottom, rightPanelWidth),
    [mode, insets.bottom, rightPanelWidth]
  );

  /**
   * Handle color change with haptic feedback
   */
  const handleColorChange = async (color: HighlightColor) => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onColorChange(color);
  };

  /**
   * Handle delete with haptic feedback
   */
  const handleDelete = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onDelete();
  };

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

      <Animated.View style={[styles.modalContent, motion.sheetStyle]} {...motion.panHandlers}>
        <DrawerHeader
          title="Change Color"
          onClose={handleBackdropPress}
          closeTestID="highlight-edit-close"
        />

        <View style={styles.body}>
          <HighlightColorPicker selectedColor={currentColor} onColorSelect={handleColorChange} />

          <DrawerWideButton
            icon="trash-outline"
            label="Delete Highlight"
            accessibilityLabel="Delete highlight"
            onPress={handleDelete}
            destructive
            testID="highlight-edit-delete"
          />
        </View>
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

const createStyles = (mode: ThemeMode, bottomInset: number, rightPanelWidth?: number) => {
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
      width: rightPanelWidth ?? '100%',
      backgroundColor: modalSpecs.backgroundColor,
      borderTopLeftRadius: modalSpecs.borderTopLeftRadius,
      // Both top corners stay round, over a panel too
      borderTopRightRadius: modalSpecs.borderTopRightRadius,
      ...floatingEdge({ edge: modalSpecs.handleColor }, 'bottom'),
      paddingBottom: Math.max(bottomInset, drawerSpecs.bottomGap),
    },
    body: {
      paddingHorizontal: drawerSpecs.sidePadding,
      paddingTop: drawerSpecs.titleToContent,
      gap: drawerSpecs.contentToActions,
    },
  });
};
