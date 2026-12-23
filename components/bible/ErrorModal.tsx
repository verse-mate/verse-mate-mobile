/**
 * ErrorModal Component
 *
 * Custom modal for displaying error messages.
 * Replaces native OS Alert.alert for a more integrated look.
 */

import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { BlurredBackdrop } from '@/components/ui/BlurredBackdrop';
import { Icon } from '@/components/ui/Icon';
import { Tappable } from '@/components/ui/Tappable';
import { MODAL_ORIENTATIONS } from '@/constants/modal';
import { useElevatedTheme } from '@/hooks/use-elevated-theme';
import { useModalSideInsets } from '@/hooks/use-modal-side-insets';
import { floatingEdge } from '@/theme/recipes';
import {
  controlSpecs,
  dialogSpecs,
  type getColors,
  iconSizes,
  shadowsOf,
  spacing,
  typography,
} from '@/theme/tokens';

interface ErrorModalProps {
  visible: boolean;
  title?: string;
  message: string;
  onClose: () => void;
  buttonText?: string;
}

export function ErrorModal({
  visible,
  title = 'Error',
  message,
  onClose,
  buttonText = 'OK',
}: ErrorModalProps) {
  const { colors } = useElevatedTheme();
  const styles = createStyles(colors);
  // A dialog opens in its own window: keep it clear of the side insets (see the hook)
  const modalSideInsets = useModalSideInsets(spacing.xl);

  return (
    <Modal
      supportedOrientations={MODAL_ORIENTATIONS}
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      presentationStyle="overFullScreen"
      hardwareAccelerated
    >
      <Pressable style={[styles.backdrop, modalSideInsets]} onPress={onClose}>
        <BlurredBackdrop />
        <Pressable style={styles.dialog} onPress={(e) => e?.stopPropagation?.()}>
          {/* Icon */}
          <View style={styles.iconContainer}>
            <Icon name="alert-circle-outline" size={iconSizes.empty} color={colors.error} />
          </View>

          {/* Title */}
          <Text style={styles.title}>{title}</Text>

          {/* Message */}
          <Text style={styles.message}>{message}</Text>

          {/* Actions */}
          <View style={styles.actions}>
            <Tappable onPress={onClose} style={[styles.button, styles.errorButton]}>
              <Text style={styles.errorButtonText}>{buttonText}</Text>
            </Tappable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const createStyles = (colors: ReturnType<typeof getColors>) =>
  StyleSheet.create({
    backdrop: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      padding: spacing.xl,
    },
    dialog: {
      backgroundColor: colors.backgroundElevated,
      borderRadius: dialogSpecs.radius,
      ...floatingEdge(colors, 'none'),
      padding: spacing.xxl,
      width: '100%',
      maxWidth: dialogSpecs.maxWidth,
      alignItems: 'center',
      ...shadowsOf(colors).dialog,
    },
    iconContainer: {
      marginBottom: spacing.lg,
    },
    title: {
      ...typography.heading,
      color: colors.textPrimary,
      marginBottom: spacing.sm,
      textAlign: 'center',
    },
    message: {
      ...typography.body,
      color: colors.textSecondary,
      textAlign: 'center',
      marginBottom: spacing.xl,
    },
    actions: {
      width: '100%',
    },
    button: {
      width: '100%',
      paddingHorizontal: spacing.lg,
      borderRadius: controlSpecs.radius,
      minHeight: controlSpecs.height,
      alignItems: 'center',
      justifyContent: 'center',
    },
    errorButton: {
      // Rule: no red fills. A destructive button is the grey button with a red label
      backgroundColor: colors.control,
    },
    errorButtonText: {
      ...typography.body,
      fontSize: controlSpecs.labelFontSize,
      fontWeight: controlSpecs.labelFontWeight,
      color: colors.textPrimary,
    },
  });
