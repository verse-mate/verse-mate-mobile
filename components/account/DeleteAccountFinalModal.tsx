import { useMemo } from 'react';
import { ActivityIndicator, Modal, StyleSheet, Text, View } from 'react-native';
import { BlurredBackdrop } from '@/components/ui/BlurredBackdrop';
import { DialogTitle } from '@/components/ui/DialogTitle';
import { Icon } from '@/components/ui/Icon';
import { Tappable } from '@/components/ui/Tappable';
import { MODAL_ORIENTATIONS } from '@/constants/modal';
import { useElevatedTheme } from '@/hooks/use-elevated-theme';
import { useModalSideInsets } from '@/hooks/use-modal-side-insets';
import { floatingEdge } from '@/theme/recipes';
import {
  controlSpecs,
  dialogSpecs,
  fontWeights,
  type getColors,
  iconSizes,
  interaction,
  radii,
  spacing,
  typography,
} from '@/theme/tokens';

/**
 * The three Delete Account steps are one family: a 48 red icon over the title, the app's dialog
 * width, and the two buttons stacked (Cancel first, the red action under it), so even the longest
 * label fits beside its icon on a narrow phone.
 */
interface DeleteAccountFinalModalProps {
  visible: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  isLoading: boolean;
}

export function DeleteAccountFinalModal({
  visible,
  onCancel,
  onConfirm,
  isLoading,
}: DeleteAccountFinalModalProps) {
  const { colors } = useElevatedTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  // A dialog opens in its own window: keep it clear of the side insets (see the hook)
  const modalSideInsets = useModalSideInsets(spacing.xl);

  return (
    <Modal
      supportedOrientations={MODAL_ORIENTATIONS}
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
    >
      <View style={[styles.overlay, modalSideInsets]}>
        <BlurredBackdrop />
        <View style={styles.modalContainer}>
          <View style={styles.header}>
            <Icon
              name="alert-circle-outline"
              size={iconSizes.dialog}
              color={colors.error}
              style={styles.icon}
            />
            <DialogTitle style={styles.title}>Are You Absolutely Sure?</DialogTitle>
          </View>

          <View style={styles.warningBox}>
            <Text style={styles.warningTitle}>This is your last chance to cancel.</Text>
            <Text style={styles.warningText}>
              Your account and all data will be permanently deleted and cannot be recovered.
            </Text>
          </View>

          <View style={styles.buttonContainer}>
            <Tappable
              style={[styles.cancelButton, isLoading && styles.buttonDisabled]}
              onPress={onCancel}
              disabled={isLoading}
              accessibilityLabel="Cancel account deletion"
              accessibilityRole="button"
            >
              <Text style={styles.cancelButtonText}>Cancel</Text>
            </Tappable>

            <Tappable
              style={[styles.confirmButton, isLoading && styles.buttonDisabled]}
              onPress={onConfirm}
              disabled={isLoading}
              accessibilityLabel="Confirm account deletion permanently"
              accessibilityRole="button"
              accessibilityHint="This action cannot be undone"
            >
              {isLoading ? (
                <ActivityIndicator color={colors.error} size="small" />
              ) : (
                <>
                  <Icon name="trash-outline" size={iconSizes.control} color={colors.error} />
                  <Text style={styles.confirmButtonText}>Yes, Delete My Account</Text>
                </>
              )}
            </Tappable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const createStyles = (colors: ReturnType<typeof getColors>) =>
  StyleSheet.create({
    overlay: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      padding: spacing.xl,
    },
    modalContainer: {
      backgroundColor: colors.backgroundElevated,
      borderRadius: dialogSpecs.radius,
      ...floatingEdge(colors, 'none'),
      padding: spacing.xxl,
      width: '100%',
      maxWidth: dialogSpecs.maxWidth,
    },
    header: {
      alignItems: 'center',
      marginBottom: spacing.lg,
    },
    icon: {
      marginBottom: spacing.md,
    },
    title: {
      ...typography.heading,
      color: colors.textPrimary,
      textAlign: 'center',
    },
    // A plain content box, like the list in the first step: no coloured edge
    warningBox: {
      backgroundColor: colors.backgroundTint,
      padding: spacing.lg,
      borderRadius: radii.lg,
      marginBottom: spacing.xl,
    },
    warningTitle: {
      ...typography.body,
      fontWeight: fontWeights.semibold,
      color: colors.error,
      marginBottom: spacing.sm,
    },
    warningText: {
      ...typography.label,
      color: colors.error,
    },
    // Stacked: Cancel first, the red action under it (the same in all three steps)
    buttonContainer: {
      gap: controlSpecs.gap,
    },
    cancelButton: {
      backgroundColor: colors.control,
      paddingHorizontal: spacing.lg,
      borderRadius: controlSpecs.radius,
      minHeight: controlSpecs.height,
      alignItems: 'center',
      justifyContent: 'center',
    },
    cancelButtonText: {
      ...typography.body,
      fontSize: controlSpecs.labelFontSize,
      fontWeight: controlSpecs.labelFontWeight,
      color: colors.textPrimary,
    },
    confirmButton: {
      // Rule: no red fills. A delete button is the grey button with a red icon and a red label
      backgroundColor: colors.control,
      paddingHorizontal: spacing.lg,
      borderRadius: controlSpecs.radius,
      minHeight: controlSpecs.height,
      flexDirection: 'row',
      gap: spacing.xs,
      alignItems: 'center',
      justifyContent: 'center',
    },
    confirmButtonText: {
      ...typography.body,
      fontSize: controlSpecs.labelFontSize,
      fontWeight: controlSpecs.labelFontWeight,
      color: colors.error,
    },
    buttonDisabled: {
      opacity: interaction.disabledOpacity,
    },
  });
