/**
 * ConfirmationModal Component
 *
 * Generic confirmation modal with customizable buttons.
 * Replaces native OS Alert.alert for confirmation dialogs.
 */

import * as Haptics from 'expo-haptics';
import type { ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { BlurredBackdrop } from '@/components/ui/BlurredBackdrop';
import { Icon, type IconName } from '@/components/ui/Icon';
import { Tappable } from '@/components/ui/Tappable';
import { MODAL_ORIENTATIONS } from '@/constants/modal';
import { useElevatedTheme } from '@/hooks/use-elevated-theme';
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
  children?: ReactNode;
  stacked?: boolean;
  onClose?: () => void;
}

export function ConfirmationModal({
  visible,
  title,
  message,
  icon = 'help-circle-outline',
  buttons,
  children,
  stacked = buttons.length > 2,
  onClose,
}: ConfirmationModalProps) {
  const { colors } = useElevatedTheme();
  const styles = createStyles(colors);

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
      <View style={styles.backdrop} onAccessibilityEscape={handleBackdropPress}>
        <BlurredBackdrop />
        <Pressable
          accessible={false}
          focusable={false}
          importantForAccessibility="no"
          style={StyleSheet.absoluteFill}
          onPress={handleBackdropPress}
          testID="confirmation-modal-backdrop"
        />
        <View style={styles.dialog}>
          <View
            style={styles.iconContainer}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            <Icon name={icon} size={iconSizes.empty} color={colors.goldText} />
          </View>

          <Text style={styles.title} accessibilityRole="header">
            {title}
          </Text>

          <Text style={styles.message}>{message}</Text>

          {children ? <View style={styles.extra}>{children}</View> : null}

          <View style={stacked ? styles.actionsVertical : styles.actionsHorizontal}>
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
        </View>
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
