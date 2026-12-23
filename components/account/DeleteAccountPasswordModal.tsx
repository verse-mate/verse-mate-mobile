import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { BlurredBackdrop } from '@/components/ui/BlurredBackdrop';
import { FocusTextInput } from '@/components/ui/FocusTextInput';
import { Icon } from '@/components/ui/Icon';
import { Tappable } from '@/components/ui/Tappable';
import { MODAL_ORIENTATIONS } from '@/constants/modal';
import { useElevatedTheme } from '@/hooks/use-elevated-theme';
import { useModalSideInsets } from '@/hooks/use-modal-side-insets';
import { floatingEdge } from '@/theme/recipes';
import {
  controlSpecs,
  dialogSpecs,
  fieldSurfaceOf,
  type getColors,
  iconSizes,
  interaction,
  radii,
  spacing,
  typography,
} from '@/theme/tokens';

interface DeleteAccountPasswordModalProps {
  visible: boolean;
  onCancel: () => void;
  onConfirm: (password: string) => void;
  isLoading: boolean;
  error?: string;
}

export function DeleteAccountPasswordModal({
  visible,
  onCancel,
  onConfirm,
  isLoading,
  error,
}: DeleteAccountPasswordModalProps) {
  const { colors } = useElevatedTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  // A dialog opens in its own window: keep it clear of the side insets (see the hook)
  const modalSideInsets = useModalSideInsets(spacing.xl);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Clear password when modal closes
  useEffect(() => {
    if (!visible) {
      setPassword('');
    }
  }, [visible]);

  const handleConfirm = () => {
    if (!isLoading && password.trim()) {
      onConfirm(password);
    }
  };

  return (
    <Modal
      supportedOrientations={MODAL_ORIENTATIONS}
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
    >
      <KeyboardAvoidingView behavior="padding" style={[styles.overlay, modalSideInsets]}>
        <BlurredBackdrop />
        <View style={styles.modalContainer}>
          {/* The same 48 red icon over the title as the steps before and after */}
          <Icon
            name="lock-closed-outline"
            size={iconSizes.dialog}
            color={colors.error}
            style={styles.icon}
          />
          <Text style={styles.title}>Verify Your Password</Text>
          <Text style={styles.subtitle}>Enter your password to confirm account deletion</Text>

          <View style={styles.inputContainer}>
            <FocusTextInput
              invalid={!!error}
              style={[styles.input, error ? styles.inputError : null]}
              placeholder="Password"
              placeholderTextColor={colors.textTertiary}
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
              editable={!isLoading}
              autoFocus
              returnKeyType="go"
              onSubmitEditing={handleConfirm}
              accessibilityLabel="Password input"
            />
            <Tappable
              style={styles.eyeIcon}
              onPress={() => setShowPassword(!showPassword)}
              disabled={isLoading}
              accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
              accessibilityRole="button"
            >
              <Icon
                name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                size={iconSizes.header}
                color={colors.textSecondary}
              />
            </Tappable>
          </View>

          {error && (
            <View style={styles.errorContainer}>
              <Icon name="alert-circle-outline" size={iconSizes.small} color={colors.error} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}

          <View style={styles.buttonContainer}>
            <Tappable
              style={[styles.cancelButton, isLoading && styles.buttonDisabled]}
              onPress={onCancel}
              disabled={isLoading}
              accessibilityLabel="Cancel"
              accessibilityRole="button"
            >
              <Text style={styles.cancelButtonText}>Cancel</Text>
            </Tappable>

            <Tappable
              style={[
                styles.deleteButton,
                (isLoading || !password.trim()) && styles.buttonDisabled,
              ]}
              onPress={handleConfirm}
              disabled={isLoading || !password.trim()}
              accessibilityLabel="Delete account"
              accessibilityRole="button"
            >
              {isLoading ? (
                <ActivityIndicator color={colors.error} size="small" />
              ) : (
                <>
                  <Icon name="trash-outline" size={iconSizes.control} color={colors.error} />
                  <Text style={styles.deleteButtonText}>Delete Account</Text>
                </>
              )}
            </Tappable>
          </View>
        </View>
      </KeyboardAvoidingView>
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
    icon: {
      alignSelf: 'center',
      marginBottom: spacing.md,
    },
    title: {
      ...typography.heading,
      color: colors.textPrimary,
      textAlign: 'center',
      marginBottom: spacing.sm,
    },
    subtitle: {
      ...typography.body,
      color: colors.textSecondary,
      textAlign: 'center',
      marginBottom: spacing.xl,
    },
    inputContainer: {
      position: 'relative',
      marginBottom: spacing.md,
    },
    // The app's input: 48 tall, radius 14, the input outline. The fill is the page colour, not the
    // usual elevated grey, because this field sits on an elevated dialog
    input: {
      borderWidth: 1,
      borderColor: colors.borderSecondary,
      borderRadius: controlSpecs.radius,
      height: controlSpecs.height,
      paddingHorizontal: spacing.lg,
      paddingRight: controlSpecs.height,
      fontSize: typography.body.fontSize,
      color: colors.textPrimary,
      ...fieldSurfaceOf(colors, colors.dialogField),
    },
    inputError: {
      borderColor: colors.error,
    },
    eyeIcon: {
      position: 'absolute',
      right: 0,
      top: 0,
      width: controlSpecs.height,
      height: controlSpecs.height,
      alignItems: 'center',
      justifyContent: 'center',
    },
    errorContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.backgroundTint,
      paddingVertical: spacing.sm,
      paddingHorizontal: spacing.md,
      borderRadius: radii.lg,
      marginBottom: spacing.md,
    },
    errorText: {
      ...typography.label,
      color: colors.error,
      marginLeft: spacing.sm,
      flex: 1,
    },
    // Stacked: Cancel first, the red action under it (the same in all three steps)
    buttonContainer: {
      gap: controlSpecs.gap,
      marginTop: spacing.sm,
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
    deleteButton: {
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
    deleteButtonText: {
      ...typography.body,
      fontSize: controlSpecs.labelFontSize,
      fontWeight: controlSpecs.labelFontWeight,
      color: colors.error,
    },
    buttonDisabled: {
      opacity: interaction.disabledOpacity,
    },
  });
