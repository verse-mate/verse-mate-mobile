/**
 * ConfirmationModal Component
 *
 * Generic confirmation modal with customizable buttons.
 * Replaces native OS Alert.alert for confirmation dialogs.
 */

import * as Haptics from 'expo-haptics';
import { Modal, StyleSheet, Text, View } from 'react-native';
import { BlurredBackdrop } from '@/components/ui/BlurredBackdrop';
import { DialogBackdrop } from '@/components/ui/DialogBackdrop';
import { DialogTitle } from '@/components/ui/DialogTitle';
import { Icon, type IconName } from '@/components/ui/Icon';
import { Private } from '@/components/ui/Private';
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
  shadowsOf,
  spacing,
  typography,
} from '@/theme/tokens';

interface ConfirmationButton {
  text: string;
  onPress: () => void;
  style?: 'default' | 'cancel' | 'destructive';
  testID?: string;
}

interface ConfirmationModalProps {
  visible: boolean;
  title: string;
  message: string;
  icon?: IconName;
  buttons: ConfirmationButton[];
  onClose?: () => void;
  /** Keeps the dialog out of the screen recordings: its words name a person */
  masked?: boolean;
}

export function ConfirmationModal({
  visible,
  title,
  message,
  icon = 'help-circle-outline',
  buttons,
  onClose,
  masked = false,
}: ConfirmationModalProps) {
  const { colors } = useElevatedTheme();
  const styles = createStyles(colors);
  const Dialog = masked ? Private : View;
  // A dialog opens in its own window: keep it clear of the side insets (see the hook)
  const modalSideInsets = useModalSideInsets(spacing.xl);

  const handleButtonPress = (button: ConfirmationButton) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    button.onPress();
  };

  const handleBackdropPress = () => {
    if (onClose) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      onClose();
    }
  };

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
      <View style={[styles.backdrop, modalSideInsets]} onAccessibilityEscape={handleBackdropPress}>
        <BlurredBackdrop />
        <DialogBackdrop onPress={handleBackdropPress} testID="confirmation-modal-backdrop" />
        <Dialog style={styles.dialog}>
          <View
            style={styles.iconContainer}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            <Icon name={icon} size={iconSizes.empty} color={colors.goldText} />
          </View>

          <DialogTitle style={styles.title}>{title}</DialogTitle>

          <Text style={styles.message}>{message}</Text>

          <View style={buttons.length > 2 ? styles.actionsVertical : styles.actionsHorizontal}>
            {buttons.map((button) => (
              <Tappable
                key={button.text}
                onPress={() => handleButtonPress(button)}
                testID={button.testID}
                accessibilityRole="button"
                style={[
                  styles.button,
                  button.style === 'destructive' && styles.destructiveButton,
                  button.style === 'cancel' && styles.cancelButton,
                  button.style === 'default' && styles.defaultButton,
                ]}
              >
                <Text
                  style={[
                    styles.buttonText,
                    button.style === 'destructive' && styles.destructiveButtonText,
                    button.style === 'cancel' && styles.cancelButtonText,
                    button.style === 'default' && styles.defaultButtonText,
                  ]}
                >
                  {button.text}
                </Text>
              </Tappable>
            ))}
          </View>
        </Dialog>
      </View>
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
    actionsHorizontal: {
      flexDirection: 'row',
      width: '100%',
      gap: controlSpecs.gap,
    },
    actionsVertical: {
      flexDirection: 'column',
      width: '100%',
      gap: controlSpecs.gap,
    },
    button: {
      flex: 1,
      paddingHorizontal: spacing.lg,
      borderRadius: controlSpecs.radius,
      minHeight: controlSpecs.height,
      alignItems: 'center',
      justifyContent: 'center',
      minWidth: 100,
    },
    defaultButton: {
      backgroundColor: colors.gold,
    },
    cancelButton: {
      backgroundColor: colors.control,
    },
    destructiveButton: {
      // Rule: no red fills. A destructive button is the grey button with a red label
      backgroundColor: colors.control,
    },
    buttonText: {
      ...typography.body,
      fontSize: controlSpecs.labelFontSize,
      fontWeight: controlSpecs.labelFontWeight,
    },
    defaultButtonText: {
      color: colors.onGold,
      fontWeight: fontWeights.onGold,
    },
    cancelButtonText: {
      color: colors.textPrimary,
    },
    destructiveButtonText: {
      color: colors.error,
    },
  });
