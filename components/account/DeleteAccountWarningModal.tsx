import { useMemo } from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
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
  radii,
  spacing,
  typography,
} from '@/theme/tokens';

/**
 * The three Delete Account steps are one family: a 48 red icon over the title, the app's dialog
 * width, and the two buttons stacked (Cancel first, the red action under it), so even the longest
 * label fits beside its icon on a narrow phone.
 */
interface DeleteAccountWarningModalProps {
  visible: boolean;
  onCancel: () => void;
  onContinue: () => void;
}

export function DeleteAccountWarningModal({
  visible,
  onCancel,
  onContinue,
}: DeleteAccountWarningModalProps) {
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
              name="warning-outline"
              size={iconSizes.dialog}
              color={colors.error}
              style={styles.icon}
            />
            <DialogTitle style={styles.title}>Delete Your Account?</DialogTitle>
          </View>

          <Text style={styles.warning}>This action is permanent and cannot be undone.</Text>

          <View style={styles.dataList}>
            <Text style={styles.dataListTitle}>
              The following data will be permanently deleted:
            </Text>

            <View style={styles.dataItem}>
              <Icon name="person-outline" size={iconSizes.small} color={colors.textSecondary} />
              <Text style={styles.dataItemText}>Profile information</Text>
            </View>

            <View style={styles.dataItem}>
              <Icon name="book-outline" size={iconSizes.small} color={colors.textSecondary} />
              <Text style={styles.dataItemText}>Reading progress and history</Text>
            </View>

            <View style={styles.dataItem}>
              <Icon name="create-outline" size={iconSizes.small} color={colors.textSecondary} />
              <Text style={styles.dataItemText}>Notes and highlights</Text>
            </View>

            <View style={styles.dataItem}>
              <Icon name="bookmark-outline" size={iconSizes.small} color={colors.textSecondary} />
              <Text style={styles.dataItemText}>Bookmarks and favorites</Text>
            </View>

            <View style={styles.dataItem}>
              <Icon name="chatbubble-outline" size={iconSizes.small} color={colors.textSecondary} />
              <Text style={styles.dataItemText}>Chat conversations</Text>
            </View>

            <View style={styles.dataItem}>
              <Icon name="settings-outline" size={iconSizes.small} color={colors.textSecondary} />
              <Text style={styles.dataItemText}>All preferences and settings</Text>
            </View>
          </View>

          <View style={styles.buttonContainer}>
            <Tappable
              style={styles.cancelButton}
              onPress={onCancel}
              accessibilityLabel="Cancel account deletion"
              accessibilityRole="button"
            >
              <Text style={styles.cancelButtonText}>Cancel</Text>
            </Tappable>

            <Tappable
              style={styles.continueButton}
              onPress={onContinue}
              accessibilityLabel="Continue with account deletion"
              accessibilityRole="button"
            >
              <Text style={styles.continueButtonText}>Continue</Text>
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
    warning: {
      ...typography.body,
      fontWeight: fontWeights.semibold,
      color: colors.error,
      textAlign: 'center',
      marginBottom: spacing.xl,
    },
    dataList: {
      backgroundColor: colors.backgroundTint,
      borderRadius: radii.lg,
      padding: spacing.lg,
      marginBottom: spacing.xl,
    },
    dataListTitle: {
      ...typography.label,
      fontWeight: fontWeights.semibold,
      color: colors.textPrimary,
      marginBottom: spacing.md,
    },
    dataItem: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: spacing.sm,
    },
    dataItemText: {
      ...typography.label,
      color: colors.textSecondary,
      marginLeft: spacing.sm,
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
    continueButton: {
      // Rule: no red fills. A destructive button is the grey button with a red label
      backgroundColor: colors.control,
      paddingHorizontal: spacing.lg,
      borderRadius: controlSpecs.radius,
      minHeight: controlSpecs.height,
      alignItems: 'center',
      justifyContent: 'center',
    },
    continueButtonText: {
      ...typography.body,
      fontSize: controlSpecs.labelFontSize,
      fontWeight: controlSpecs.labelFontWeight,
      color: colors.error,
    },
  });
