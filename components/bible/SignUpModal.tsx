import { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { BlurredBackdrop } from '@/components/ui/BlurredBackdrop';
import { FocusTextInput } from '@/components/ui/FocusTextInput';
import { Icon } from '@/components/ui/Icon';
import { Tappable } from '@/components/ui/Tappable';
import { MODAL_ORIENTATIONS } from '@/constants/modal';
import { useSSOLogin } from '@/hooks/auth/useSSOLogin';
import { useElevatedTheme } from '@/hooks/use-elevated-theme';
import { useModalSideInsets } from '@/hooks/use-modal-side-insets';
import { useSignup } from '@/hooks/useSignup';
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

interface SignUpModalProps {
  visible: boolean;
  onClose: () => void;
  onSwitchToSignIn: () => void;
  onAuthSuccess?: () => void;
  /** Whether to use a system Modal (true) or a View overlay (false) */
  useModal?: boolean;
  /** Controlled state for first name */
  firstName: string;
  /** Setter for first name */
  setFirstName: (value: string) => void;
  /** Controlled state for last name */
  lastName: string;
  /** Setter for last name */
  setLastName: (value: string) => void;
  /** Controlled state for email */
  email: string;
  /** Setter for email */
  setEmail: (value: string) => void;
  /** Controlled state for password */
  password: string;
  /** Setter for password */
  setPassword: (value: string) => void;
  /** Controlled state for confirm password */
  confirmPassword: string;
  /** Setter for confirm password */
  setConfirmPassword: (value: string) => void;
}

/**
 * SignUpModal Component
 *
 * Modal for user registration with email/password.
 * Appears as the default when users try to save highlights while logged out.
 */
export default function SignUpModal({
  visible,
  onClose,
  onSwitchToSignIn,
  onAuthSuccess,
  useModal = true,
  firstName,
  setFirstName,
  lastName,
  setLastName,
  email,
  setEmail,
  password,
  setPassword,
  confirmPassword,
  setConfirmPassword,
}: SignUpModalProps) {
  const { colors } = useElevatedTheme();
  // Local UI state
  const [showPassword, setShowPassword] = useState(false);
  const [focusedBox, setFocusedBox] = useState<'password' | 'confirm' | null>(null);
  const [validationError, setValidationError] = useState('');
  const { mutate: signup, isPending, error: signupError } = useSignup();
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

  const handleSignUp = () => {
    if (!firstName || !lastName || !email || !password || !confirmPassword) {
      return;
    }

    // Validate password match
    if (password !== confirmPassword) {
      setValidationError('Passwords do not match');
      return;
    }

    setValidationError('');
    signup(
      {
        body: {
          firstName,
          lastName,
          email,
          password,
        },
      },
      {
        onSuccess: () => {
          // Clear form
          setFirstName('');
          setLastName('');
          setEmail('');
          setPassword('');
          setConfirmPassword('');
          setValidationError('');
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

  // Combined error display
  const displayError = validationError || signupError?.message || ssoError;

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
          <Text style={styles.title}>Sign Up</Text>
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

        {/* Sign Up Form */}
        <View style={styles.form}>
          <View style={styles.nameRow}>
            <FocusTextInput
              style={[styles.input, styles.nameInput]}
              placeholder="First Name"
              placeholderTextColor={colors.textTertiary}
              value={firstName}
              onChangeText={setFirstName}
              autoCapitalize="words"
              editable={!isPending && !isGoogleLoading && !isAppleLoading}
            />
            <FocusTextInput
              style={[styles.input, styles.nameInput]}
              placeholder="Last Name"
              placeholderTextColor={colors.textTertiary}
              value={lastName}
              onChangeText={setLastName}
              autoCapitalize="words"
              editable={!isPending && !isGoogleLoading && !isAppleLoading}
            />
          </View>
          <FocusTextInput
            style={styles.input}
            placeholder="Email"
            placeholderTextColor={colors.textTertiary}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
            editable={!isPending && !isGoogleLoading && !isAppleLoading}
          />
          <View
            style={[
              styles.passwordContainer,
              focusedBox === 'password' && { borderColor: colors.focus },
            ]}
          >
            <FocusTextInput
              onFocusChange={(on) => setFocusedBox(on ? 'password' : null)}
              style={styles.passwordInput}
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
          <View
            style={[
              styles.passwordContainer,
              focusedBox === 'confirm' && { borderColor: colors.focus },
            ]}
          >
            <FocusTextInput
              onFocusChange={(on) => setFocusedBox(on ? 'confirm' : null)}
              style={styles.passwordInput}
              placeholder="Confirm Password"
              placeholderTextColor={colors.textTertiary}
              secureTextEntry={!showPassword}
              value={confirmPassword}
              onChangeText={setConfirmPassword}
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

          {/* Sign Up Button */}
          <Tappable
            style={[
              styles.signUpButton,
              (isPending ||
                !firstName ||
                !lastName ||
                !email ||
                !password ||
                !confirmPassword ||
                isGoogleLoading ||
                isAppleLoading) &&
                styles.signUpButtonDisabled,
            ]}
            onPress={handleSignUp}
            disabled={
              isPending ||
              !firstName ||
              !lastName ||
              !email ||
              !password ||
              !confirmPassword ||
              isGoogleLoading ||
              isAppleLoading
            }
          >
            {isPending ? (
              <ActivityIndicator color={colors.onGold} />
            ) : (
              <Text style={styles.signUpButtonText}>Sign Up</Text>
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
          {/* Google Sign-Up */}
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

          {/* Apple Sign-Up */}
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

        {/* Switch to Sign In */}
        <View style={styles.switchContainer}>
          <Text style={styles.switchText}>Already have an account? </Text>
          <Tappable
            onPress={() => {
              resetSSOError();
              onSwitchToSignIn();
            }}
            hitSlop={10}
          >
            <Text style={styles.switchLink}>Sign In</Text>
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
 * Creates styles for SignUpModal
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
    nameRow: {
      flexDirection: 'row',
      gap: spacing.md,
    },
    nameInput: {
      flex: 1,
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
    signUpButton: {
      backgroundColor: colors.gold,
      paddingVertical: spacing.md,
      borderRadius: controlSpecs.radius,
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: controlSpecs.height,
    },
    signUpButtonDisabled: {
      opacity: interaction.disabledOpacity,
    },
    signUpButtonText: {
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
      marginBottom: spacing.lg,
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
