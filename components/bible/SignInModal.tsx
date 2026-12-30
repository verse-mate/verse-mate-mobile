import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { BlurredBackdrop } from '@/components/ui/BlurredBackdrop';
import { FocusTextInput } from '@/components/ui/FocusTextInput';
import { Icon } from '@/components/ui/Icon';
import { Tappable } from '@/components/ui/Tappable';
import { MODAL_ORIENTATIONS } from '@/constants/modal';
import { useSSOLogin } from '@/hooks/auth/useSSOLogin';
import { useElevatedTheme } from '@/hooks/use-elevated-theme';
import { useModalSideInsets } from '@/hooks/use-modal-side-insets';
import { useLogin } from '@/hooks/useLogin';
import { floatingEdge } from '@/theme/recipes';
import {
  controlSpecs,
  dialogSpecs,
  fieldSurfaceOf,
  fontSizes,
  fontWeights,
  iconSizes,
  interaction,
  shadowsOf,
  spacing,
  typography,
} from '@/theme/tokens';

interface SignInModalProps {
  visible: boolean;
  onClose: () => void;
  onSwitchToSignUp: () => void;
  onAuthSuccess?: () => void;
  /** Whether to use a system Modal (true) or a View overlay (false) */
  useModal?: boolean;
  /** Controlled state for email */
  email: string;
  /** Setter for email */
  setEmail: (value: string) => void;
  /** Controlled state for password */
  password: string;
  /** Setter for password */
  setPassword: (value: string) => void;
}

/**
 * SignInModal Component
 *
 * Modal for user authentication with email/password and SSO options.
 * Appears when users try to save highlights while logged out.
 */
export default function SignInModal({
  visible,
  onClose,
  onSwitchToSignUp,
  onAuthSuccess,
  useModal = true,
  email,
  setEmail,
  password,
  setPassword,
}: SignInModalProps) {
  const { colors } = useElevatedTheme();
  // Local UI state
  const [showPassword, setShowPassword] = useState(false);
  const [passwordFocused, setPasswordFocused] = useState(false);
  const { mutate: login, isPending, error: loginError } = useLogin();
  const {
    signInWithGoogle,
    signInWithApple,
    isGoogleLoading,
    isAppleLoading,
    isGoogleAvailable,
    isAppleAvailable,
    error: ssoError,
    resetError: resetSSOError,
  } = useSSOLogin();

  const handleSignIn = () => {
    if (!email || !password) {
      return;
    }

    login(
      {
        body: {
          email,
          password,
        },
      },
      {
        onSuccess: () => {
          // Clear form
          setEmail('');
          setPassword('');
          // Close modal and notify parent of successful auth
          onClose();
          onAuthSuccess?.();
        },
      }
    );
  };

  const handleGoogleSignIn = async () => {
    await signInWithGoogle();
  };

  const handleAppleSignIn = async () => {
    await signInWithApple();
  };

  // Close and notify on SSO success (if not handled by AuthContext state)
  // Since useSSOLogin completes the backend login, we can close if it succeeds
  useEffect(() => {
    if (visible && !isGoogleLoading && !isAppleLoading && !ssoError && !isPending) {
      // We don't have a direct 'success' flag from useSSOLogin, but we can assume
      // if it was loading and now isn't, and there's no error, it might have worked.
      // However, AuthContext provides the true state.
    }
  }, [isGoogleLoading, isAppleLoading, ssoError, visible, isPending]);

  // Combined error display
  const displayError = loginError?.message || ssoError;

  const styles = createStyles(colors);
  // A dialog opens in its own window: keep it clear of the side insets (see the hook)
  const modalSideInsets = useModalSideInsets(spacing.xl);

  if (!visible) return null;

  const content = (
    <View style={[styles.modalContainer, useModal && modalSideInsets]}>
      <BlurredBackdrop />
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
      <View style={styles.modalContent}>
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.title}>Sign In</Text>
          <Tappable
            accessibilityRole="button"
            accessibilityLabel="Close"
            onPress={() => {
              resetSSOError();
              onClose();
            }}
            hitSlop={10}
          >
            <Icon name="close" size={iconSizes.header} color={colors.textPrimary} />
          </Tappable>
        </View>

        {/* Email/Password Form */}
        <View style={styles.form}>
          <FocusTextInput
            style={styles.input}
            accessibilityLabel="Email"
            autoCorrect={false}
            placeholder="Email"
            placeholderTextColor={colors.textTertiary}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
            editable={!isPending && !isGoogleLoading && !isAppleLoading}
          />
          <View
            style={[styles.passwordContainer, passwordFocused && { borderColor: colors.focus }]}
          >
            <FocusTextInput
              onFocusChange={setPasswordFocused}
              style={styles.passwordInput}
              accessibilityLabel="Password"
              placeholder="Password"
              placeholderTextColor={colors.textTertiary}
              secureTextEntry={!showPassword}
              value={password}
              onChangeText={setPassword}
              editable={!isPending && !isGoogleLoading && !isAppleLoading}
            />
            <Tappable
              accessibilityRole="button"
              accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
              style={styles.eyeIcon}
              onPress={() => setShowPassword(!showPassword)}
              hitSlop={10}
            >
              <Icon
                name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                size={iconSizes.control}
                color={colors.textSecondary}
              />
            </Tappable>
          </View>

          {/* Error Message */}
          {displayError && <Text style={styles.errorText}>{displayError}</Text>}

          {/* Sign In Button */}
          <Tappable
            style={[
              styles.signInButton,
              (isPending || !email || !password || isGoogleLoading || isAppleLoading) &&
                styles.signInButtonDisabled,
            ]}
            onPress={handleSignIn}
            disabled={isPending || !email || !password || isGoogleLoading || isAppleLoading}
          >
            {isPending ? (
              <ActivityIndicator color={colors.onGold} />
            ) : (
              <Text style={styles.signInButtonText}>Sign In</Text>
            )}
          </Tappable>
        </View>

        {/* Divider */}
        {(isGoogleAvailable || isAppleAvailable) && (
          <View style={styles.divider}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerText}>OR</Text>
            <View style={styles.dividerLine} />
          </View>
        )}

        {/* SSO Options */}
        <View style={styles.ssoContainer}>
          {/* Google Sign-In */}
          {isGoogleAvailable && (
            <Tappable
              style={[
                styles.ssoButton,
                (isPending || isGoogleLoading || isAppleLoading) && styles.ssoButtonDisabled,
              ]}
              onPress={handleGoogleSignIn}
              disabled={isPending || isGoogleLoading || isAppleLoading}
            >
              {isGoogleLoading ? (
                <ActivityIndicator color={colors.textPrimary} />
              ) : (
                <>
                  <Icon name="logo-google" size={iconSizes.control} color={colors.textPrimary} />
                  <Text style={styles.ssoButtonText}>Continue with Google</Text>
                </>
              )}
            </Tappable>
          )}

          {/* Apple Sign-In */}
          {isAppleAvailable && (
            <Tappable
              style={[
                styles.ssoButton,
                (isPending || isGoogleLoading || isAppleLoading) && styles.ssoButtonDisabled,
              ]}
              onPress={handleAppleSignIn}
              disabled={isPending || isGoogleLoading || isAppleLoading}
            >
              {isAppleLoading ? (
                <ActivityIndicator color={colors.textPrimary} />
              ) : (
                <>
                  <Icon name="logo-apple" size={iconSizes.control} color={colors.textPrimary} />
                  <Text style={styles.ssoButtonText}>Continue with Apple</Text>
                </>
              )}
            </Tappable>
          )}
        </View>

        {/* Switch to Sign Up */}
        <View style={styles.switchContainer}>
          <Text style={styles.switchText}>Don&apos;t have an account? </Text>
          <Tappable
            onPress={() => {
              resetSSOError();
              onSwitchToSignUp();
            }}
            hitSlop={10}
          >
            <Text style={styles.switchLink}>Sign Up</Text>
          </Tappable>
        </View>
      </View>
    </View>
  );

  // Conditional rendering based on useModal prop
  if (useModal) {
    return (
      <Modal
        supportedOrientations={MODAL_ORIENTATIONS}
        transparent
        animationType="fade"
        visible={visible}
        onRequestClose={onClose}
      >
        {content}
      </Modal>
    );
  }

  // Non-modal rendering (absolute positioned View)
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {content}
    </View>
  );
}

/**
 * Creates styles for SignInModal
 */
function createStyles(colors: ReturnType<typeof import('@/theme/tokens').getColors>) {
  return StyleSheet.create({
    modalContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      padding: spacing.xl,
    },
    modalContent: {
      width: '100%',
      maxWidth: dialogSpecs.formMaxWidth,
      backgroundColor: colors.backgroundElevated,
      borderRadius: dialogSpecs.radius,
      ...floatingEdge(colors, 'none'),
      padding: spacing.xxl,
      ...shadowsOf(colors).dialog,
    },
    header: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: spacing.lg,
    },
    title: {
      ...typography.heading,
      color: colors.textPrimary,
    },
    form: {
      marginBottom: spacing.lg,
    },
    input: {
      height: controlSpecs.height,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: controlSpecs.radius,
      marginBottom: spacing.md,
      paddingHorizontal: spacing.md,
      fontSize: fontSizes.body,
      color: colors.textPrimary,
      ...fieldSurfaceOf(colors, colors.dialogField),
    },
    passwordContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      height: controlSpecs.height,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: controlSpecs.radius,
      marginBottom: spacing.md,
      ...fieldSurfaceOf(colors, colors.dialogField),
    },
    passwordInput: {
      flex: 1,
      height: '100%',
      paddingHorizontal: spacing.md,
      fontSize: fontSizes.body,
      color: colors.textPrimary,
    },
    eyeIcon: {
      paddingHorizontal: spacing.md,
      justifyContent: 'center',
      alignItems: 'center',
    },
    errorText: {
      color: colors.error,
      fontSize: fontSizes.bodySmall,
      marginBottom: spacing.sm,
    },
    signInButton: {
      backgroundColor: colors.gold,
      paddingVertical: spacing.md,
      borderRadius: controlSpecs.radius,
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: controlSpecs.height,
    },
    signInButtonDisabled: {
      opacity: interaction.disabledOpacity,
    },
    signInButtonText: {
      color: colors.onGold,
      fontSize: fontSizes.body,
      fontWeight: fontWeights.onGold,
    },
    divider: {
      flexDirection: 'row',
      alignItems: 'center',
      marginVertical: spacing.lg,
    },
    dividerLine: {
      flex: 1,
      height: StyleSheet.hairlineWidth,
      backgroundColor: colors.border,
    },
    dividerText: {
      marginHorizontal: spacing.md,
      color: colors.textSecondary,
      fontSize: fontSizes.bodySmall,
    },
    ssoContainer: {
      gap: spacing.md,
    },
    ssoButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
      paddingVertical: spacing.md,
      borderRadius: controlSpecs.radius,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.background,
      minHeight: controlSpecs.height,
    },
    ssoButtonDisabled: {
      opacity: interaction.disabledOpacity,
    },
    ssoButtonText: {
      fontSize: fontSizes.body,
      color: colors.textPrimary,
      fontWeight: controlSpecs.labelFontWeight,
    },
    ssoButtonTextDisabled: {
      color: colors.textSecondary,
    },
    switchContainer: {
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
      marginTop: spacing.lg,
    },
    switchText: {
      fontSize: fontSizes.body,
      color: colors.textSecondary,
    },
    switchLink: {
      fontSize: fontSizes.body,
      color: colors.goldText,
      fontWeight: fontWeights.semibold,
    },
  });
}
