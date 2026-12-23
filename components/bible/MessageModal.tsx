import { useMemo } from 'react';
import { Dimensions, Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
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
  fontWeights,
  type getColors,
  iconSizes,
  shadowsOf,
  spacing,
  typography,
} from '@/theme/tokens';

interface MessageModalProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  message: string;
}

const { width } = Dimensions.get('window');

export const MessageModal = ({ visible, onClose, title, message }: MessageModalProps) => {
  const { colors } = useElevatedTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  // A dialog opens in its own window: keep it clear of the side insets (see the hook)
  const modalSideInsets = useModalSideInsets();

  if (!visible) return null;

  return (
    <Modal
      supportedOrientations={MODAL_ORIENTATIONS}
      transparent
      visible={visible}
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={[styles.overlay, modalSideInsets]}>
        <BlurredBackdrop />
        <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={onClose} />
        <Animated.View
          entering={FadeIn.duration(200)}
          exiting={FadeOut.duration(200)}
          style={styles.container}
        >
          <View style={styles.iconContainer}>
            <Icon
              name="information-circle-outline"
              size={iconSizes.dialog}
              color={colors.textPrimary}
            />
          </View>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.message}>{message}</Text>
          <Tappable style={styles.button} onPress={onClose}>
            <Text style={styles.buttonText}>OK</Text>
          </Tappable>
        </Animated.View>
      </View>
    </Modal>
  );
};

const createStyles = (colors: ReturnType<typeof getColors>) =>
  StyleSheet.create({
    overlay: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
    },
    container: {
      width: width * 0.8,
      maxWidth: dialogSpecs.maxWidth,
      backgroundColor: colors.backgroundElevated,
      borderRadius: dialogSpecs.radius,
      ...floatingEdge(colors, 'none'),
      padding: spacing.xxl,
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
    button: {
      backgroundColor: colors.gold,
      paddingHorizontal: spacing.xxl,
      borderRadius: controlSpecs.radius,
      minHeight: controlSpecs.height,
      minWidth: 100,
      alignItems: 'center',
      justifyContent: 'center',
    },
    buttonText: {
      ...typography.body,
      fontSize: controlSpecs.labelFontSize,
      fontWeight: fontWeights.onGold,
      color: colors.onGold,
    },
  });
