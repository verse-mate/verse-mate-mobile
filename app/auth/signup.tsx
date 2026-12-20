/**
 * Signup Screen
 *
 * User registration screen with first name, last name, email, and password fields.
 * Includes SSO buttons for Google and Apple Sign-In.
 * Includes real-time password requirements validation and navigation to login.
 *
 * @see Task Group 6.3: Create app/auth/signup.tsx
 * @see Task Group 5: SSO Integration
 */

import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { AuthError, AuthScreen, AuthSubmit, AuthSwitchLink } from '@/components/auth/AuthScreen';
import { PasswordRequirements } from '@/components/auth/PasswordRequirements';
import { PlanSignInTop } from '@/components/auth/PlanSignInTop';
import { SSOButtons } from '@/components/auth/SSOButtons';
import { Button } from '@/components/Button';
import { TextInput } from '@/components/ui/TextInput';
import { useSSOLogin } from '@/hooks/auth/useSSOLogin';
import { useSignup } from '@/hooks/useSignup';
import { validatePassword } from '@/lib/auth/password-validation';
import { safeReturnTo } from '@/lib/auth/return-to';
import { pageSpecs } from '@/theme/tokens';

/**
 * Signup Screen Component
 *
 * Features:
 * - SSO buttons (Google, Apple on iOS)
 * - First name and last name fields (side-by-side on tablet/desktop, stacked on mobile)
 * - Email field
 * - Password field with visibility toggle
 * - Real-time password requirements validation
 * - Form validation (all fields required, email format, password requirements)
 * - Submit button disabled until all validations pass
 * - Navigation to login screen
 * - "Continue without account" option
 */
export default function Signup() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{
    fromOnboarding?: string;
    returnTo?: string;
  }>();
  const returnTo = safeReturnTo(params.returnTo);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const [errors, setErrors] = useState({
    firstName: '',
    lastName: '',
    email: '',
    password: '',
  });

  const { mutate: signup, isPending, error, isSuccess } = useSignup();
  const {
    signInWithGoogle,
    signInWithApple,
    isGoogleLoading,
    isAppleLoading,
    error: ssoError,
    resetError: resetSsoError,
    isSuccess: isSSOSuccess,
  } = useSSOLogin();

  // Navigate after successful signup (email/password or SSO)
  useEffect(() => {
    if (isSuccess || isSSOSuccess) {
      if (returnTo) {
        router.dismissTo(returnTo as never);
      } else if (params.fromOnboarding === 'true') {
        router.replace('/bible/1/1');
      } else {
        // Otherwise just dismiss the modal (return to previous screen)
        router.dismiss();
      }
    }
  }, [isSuccess, isSSOSuccess, params.fromOnboarding, returnTo]);

  // Validate email format
  const validateEmail = (email: string): boolean => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  };

  // Check if form is valid
  const isFormValid = (): boolean => {
    return (
      firstName.length >= 1 &&
      firstName.length <= 100 &&
      lastName.length >= 1 &&
      lastName.length <= 100 &&
      validateEmail(email) &&
      validatePassword(password) &&
      password.length <= 20
    );
  };

  // Handle form submission
  const handleSubmit = () => {
    // Reset errors
    setErrors({
      firstName: '',
      lastName: '',
      email: '',
      password: '',
    });
    resetSsoError();

    // Validate all fields
    const newErrors = {
      firstName: '',
      lastName: '',
      email: '',
      password: '',
    };

    if (!firstName || firstName.length < 1 || firstName.length > 100) {
      newErrors.firstName = 'First name must be between 1 and 100 characters';
    }

    if (!lastName || lastName.length < 1 || lastName.length > 100) {
      newErrors.lastName = 'Last name must be between 1 and 100 characters';
    }

    if (!validateEmail(email)) {
      newErrors.email = 'Please enter a valid email address';
    }

    if (!validatePassword(password)) {
      newErrors.password = 'Password does not meet requirements';
    }

    if (password.length > 20) {
      newErrors.password = 'Password must be 20 characters or less';
    }

    // If there are errors, set them and return
    if (Object.values(newErrors).some((error) => error !== '')) {
      setErrors(newErrors);
      return;
    }

    // Submit form
    signup({
      body: {
        firstName,
        lastName,
        email,
        password,
      },
    });
  };

  // Handle navigation to login (replace instead of push to avoid modal stacking)
  const handleLoginPress = () => {
    if (returnTo) {
      router.replace({ pathname: '/auth/login', params: { returnTo } });
    } else if (params.fromOnboarding === 'true') {
      router.replace('/auth/login?fromOnboarding=true');
    } else {
      router.replace('/auth/login');
    }
  };

  // Handle continue without account
  const handleContinueWithout = () => {
    if (router.canGoBack()) {
      router.dismiss();
    } else {
      router.replace('/bible/1/1');
    }
  };

  return (
    <AuthScreen
      title={t('auth.signup.title')}
      subtitle={t('auth.signup.subtitle')}
      top={returnTo ? <PlanSignInTop returnTo={returnTo} testID="signup-close" /> : null}
      standalone={params.fromOnboarding === 'true'}
      dismissible={!(isPending || isGoogleLoading || isAppleLoading)}
      tall
      footer={
        returnTo ? null : (
          <Button
            title={t('auth.login.continue_without')}
            onPress={handleContinueWithout}
            variant="quiet"
            fullWidth
            testID="signup-continue-without-account"
          />
        )
      }
    >
      {/* SSO Buttons */}
      <SSOButtons
        onGooglePress={signInWithGoogle}
        onApplePress={signInWithApple}
        isGoogleLoading={isGoogleLoading}
        isAppleLoading={isAppleLoading}
        error={ssoError}
      />

      {/* First Name and Last Name Row */}
      <View style={styles.nameRow}>
        <View style={styles.nameField}>
          <TextInput
            label={t('auth.signup.first_name_label')}
            value={firstName}
            onChangeText={setFirstName}
            error={errors.firstName}
            testID="signup-first-name"
            autoCapitalize="words"
          />
        </View>
        <View style={styles.nameField}>
          <TextInput
            label={t('auth.signup.last_name_label')}
            value={lastName}
            onChangeText={setLastName}
            error={errors.lastName}
            testID="signup-last-name"
            autoCapitalize="words"
          />
        </View>
      </View>

      {/* Email */}
      <TextInput
        label={t('auth.signup.email_label')}
        value={email}
        onChangeText={setEmail}
        placeholder={t('auth.login.email_placeholder')}
        keyboardType="email-address"
        autoCorrect={false}
        spellCheck={false}
        error={errors.email}
        testID="signup-email"
      />

      {/* Password */}
      <TextInput
        label={t('auth.signup.password_label')}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoCorrect={false}
        spellCheck={false}
        error={errors.password}
        testID="signup-password"
        autoComplete="off"
        textContentType="none"
      />

      {/* Password Requirements */}
      <PasswordRequirements password={password} />

      {/* Network Error Display */}
      {error && !ssoError && (
        <AuthError message={error?.message || t('auth.errors.network_error')} />
      )}

      {/* Submit Button */}
      <AuthSubmit>
        <Button
          title={t('auth.signup.submit')}
          loading={isPending}
          onPress={handleSubmit}
          variant="primary"
          fullWidth
          disabled={!isFormValid() || isGoogleLoading || isAppleLoading}
          testID="signup-submit"
        />
      </AuthSubmit>

      {/* Login Link */}
      <AuthSwitchLink
        prompt={t('auth.signup.have_account')}
        action={t('auth.signup.sign_in')}
        onPress={handleLoginPress}
        testID="signup-login-link"
      />
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  nameRow: {
    flexDirection: 'row',
    gap: pageSpecs.fieldGap,
  },
  nameField: {
    flex: 1,
  },
});
