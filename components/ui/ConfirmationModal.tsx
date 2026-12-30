/**
 * ConfirmationModal Component
 *
 * Generic confirmation modal with customizable buttons.
 * Replaces native OS Alert.alert for confirmation dialogs.
 */

import * as Haptics from 'expo-haptics';
import type { ReactNode } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { BlurredBackdrop } from '@/components/ui/BlurredBackdrop';
import { DialogBackdrop } from '@/components/ui/DialogBackdrop';
import { DialogTitle } from '@/components/ui/DialogTitle';
import { Icon, type IconName } from '@/components/ui/Icon';
import { Private } from '@/components/ui/Private';
import { Tappable } from '@/components/ui/Tappable';
import { MODAL_ORIENTATIONS } from '@/constants/modal';
import { useElevatedTheme } from '@/hooks/use-elevated-theme';
import { useLargeText } from '@/hooks/use-large-text';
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
  /** The whole name for a screen reader, when the text leaves out whom it is about */
  label?: string;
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
  /** A choice to make before the buttons */
  children?: ReactNode;
  /** One button above the other, for names too long to stand side by side */
  stacked?: boolean;
}

export function ConfirmationModal({
  visible,
  title,
  message,
  icon = 'help-circle-outline',
  buttons,
  onClose,
  masked = false,
  children,
  stacked = buttons.length > 2,
}: ConfirmationModalProps) {
  const oneBelowTheOther = useLargeText() || stacked;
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
          <ScrollView
            style={styles.words}
            contentContainerStyle={styles.wordsContent}
            alwaysBounceVertical={false}
          >
            <View
              style={styles.iconContainer}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              <Icon name={icon} size={iconSizes.empty} color={colors.goldText} />
            </View>

            <DialogTitle key={title} style={styles.title}>
              {title}
            </DialogTitle>

            <Text style={styles.message}>{message}</Text>

            {children ? <View style={styles.extra}>{children}</View> : null}
          </ScrollView>

          <View style={oneBelowTheOther ? styles.actionsVertical : styles.actionsHorizontal}>
            {buttons.map((button) => (
              <Tappable
                key={button.text}
                onPress={() => handleButtonPress(button)}
                testID={button.testID}
                accessibilityRole="button"
                accessibilityLabel={button.label}
                style={[
                  styles.button,
                  !oneBelowTheOther && styles.sideBySide,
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
      maxHeight: '100%',
      alignItems: 'center',
      ...shadowsOf(colors).dialog,
    },
    words: { flexGrow: 0, flexShrink: 1, width: '100%' },
    wordsContent: { alignItems: 'center' },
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
    extra: { width: '100%', marginBottom: spacing.xl },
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
    sideBySide: { flex: 1 },
    button: {
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.sm,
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
