/**
 * ConfirmationModal Component
 *
 * Generic confirmation modal with customizable buttons.
 * Replaces native OS Alert.alert for confirmation dialogs.
 */

import * as Haptics from 'expo-haptics';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { BlurredBackdrop } from '@/components/ui/BlurredBackdrop';
import { Icon, type IconName } from '@/components/ui/Icon';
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
  LARGE_TEXT,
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
}

export function ConfirmationModal({
  visible,
  title,
  message,
  icon = 'help-circle-outline',
  buttons,
  onClose,
}: ConfirmationModalProps) {
  const { colors } = useElevatedTheme();
  const styles = createStyles(colors);
  const stacked = useWindowDimensions().fontScale > LARGE_TEXT || buttons.length > 2;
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
        <Pressable
          accessible={false}
          focusable={false}
          importantForAccessibility="no"
          style={StyleSheet.absoluteFill}
          onPress={handleBackdropPress}
          testID="confirmation-modal-backdrop"
        />
        <View style={styles.dialog}>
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

            <Text style={styles.title} accessibilityRole="header">
              {title}
            </Text>

            <Text style={styles.message}>{message}</Text>
          </ScrollView>

          <View style={stacked ? styles.actionsVertical : styles.actionsHorizontal}>
            {buttons.map((button) => (
              <Tappable
                key={button.text}
                onPress={() => handleButtonPress(button)}
                testID={button.testID}
                accessibilityRole="button"
                style={[
                  styles.button,
                  !stacked && styles.sideBySideButton,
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
      maxHeight: '100%',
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
    words: { flexGrow: 0, flexShrink: 1, alignSelf: 'stretch' },
    wordsContent: { alignItems: 'center' },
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
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.sm,
      borderRadius: controlSpecs.radius,
      minHeight: controlSpecs.height,
      alignItems: 'center',
      justifyContent: 'center',
      minWidth: 100,
    },
    sideBySideButton: { flex: 1 },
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
      textAlign: 'center',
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
