/**
 * Login Screen
 *
 * User login screen with email and password fields.
 * Includes SSO buttons for Google and Apple Sign-In.
 * Includes form validation and navigation to signup.
 *
 * @see Task Group 6.4: Create app/auth/login.tsx
 * @see Task Group 5: SSO Integration
 */

import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { AuthError, AuthScreen, AuthSubmit, AuthSwitchLink } from '@/components/auth/AuthScreen';
import { PlanSignInTop } from '@/components/auth/PlanSignInTop';
import { SSOButtons } from '@/components/auth/SSOButtons';
import { Button } from '@/components/Button';
import { TextInput } from '@/components/ui/TextInput';
import { useSSOLogin } from '@/hooks/auth/useSSOLogin';
import { useInvitation } from '@/hooks/plan-groups';
import { useLogin } from '@/hooks/useLogin';
import { invitationCodeOf, safeReturnTo } from '@/lib/auth/return-to';
import type { Invitation } from '@/lib/plan-groups/invitation';
import { controlSpecs } from '@/theme/tokens';

/**
 * Login Screen Component
 *
 * Features:
 * - SSO buttons (Google, Apple on iOS)
 * - Email field
 * - Password field with visibility toggle
 * - Form validation (email format, password required)
 * - Submit button disabled until all validations pass
 * - Navigation to signup screen
 * - "Continue without account" option
 */
export default function Login() {
  const returnTo = safeReturnTo(useLocalSearchParams<{ returnTo?: string }>().returnTo);
  const code = invitationCodeOf(returnTo);
  return code ? (
    <InvitedLogin code={code} returnTo={returnTo} />
  ) : (
    <LoginForm returnTo={returnTo} />
  );
}

function InvitedLogin({ code, returnTo }: { code: string; returnTo: string | undefined }) {
  return <LoginForm returnTo={returnTo} invitation={useInvitation(code).data} />;
}

function LoginForm({
  returnTo,
  invitation,
}: {
  returnTo: string | undefined;
  invitation?: Invitation;
}) {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ fromOnboarding?: string }>();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const [errors, setErrors] = useState({
    email: '',
    password: '',
  });

  const { mutate: login, isPending, error, isSuccess } = useLogin();
  const {
    signInWithGoogle,
    signInWithApple,
    isGoogleLoading,
    isAppleLoading,
    error: ssoError,
    resetError: resetSsoError,
    isSuccess: isSSOSuccess,
  } = useSSOLogin();

  // Navigate after successful login (email/password or SSO)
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
    return validateEmail(email) && password.length > 0;
  };

  // Handle form submission
  const handleSubmit = () => {
    if (isPending || isGoogleLoading || isAppleLoading) return;
    // Reset errors
    setErrors({
      email: '',
      password: '',
    });
    resetSsoError();

    // Validate all fields
    const newErrors = {
      email: '',
      password: '',
    };

    if (!validateEmail(email)) {
      newErrors.email = 'Please enter a valid email address';
    }

    if (!password || password.length === 0) {
      newErrors.password = 'Password is required';
    }

    // If there are errors, set them and return
    if (Object.values(newErrors).some((error) => error !== '')) {
      setErrors(newErrors);
      return;
    }

    // Submit form
    login({
      body: {
        email,
        password,
      },
    });
  };

  // Handle navigation to signup (replace instead of push to avoid modal stacking)
  const handleSignupPress = () => {
    if (returnTo) {
      router.replace({ pathname: '/auth/signup', params: { returnTo } });
    } else if (params.fromOnboarding === 'true') {
      router.replace('/auth/signup?fromOnboarding=true');
    } else {
      router.replace('/auth/signup');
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

  const title = (() => {
    if (!invitation) return t('auth.login.welcome_back');
    return invitation.host
      ? t('invitation.signIn.title', { name: invitation.host })
      : t('invitation.signIn.titleNoName');
  })();

  return (
    <AuthScreen
      title={title}
      masked={!!invitation?.host}
      subtitle={t(invitation ? 'invitation.signIn.subtitle' : 'auth.login.subtitle')}
      top={returnTo ? <PlanSignInTop returnTo={returnTo} testID="login-close" /> : null}
      standalone={params.fromOnboarding === 'true'}
      dismissible={!(isPending || isGoogleLoading || isAppleLoading)}
      keepEndAboveKeyboard
      footer={
        returnTo ? null : (
          <Button
            title={t('auth.login.continue_without')}
            onPress={handleContinueWithout}
            variant="quiet"
            fullWidth
            testID="login-continue-without-account"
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

      {/* Email */}
      <TextInput
        label={t('auth.login.email_label')}
        value={email}
        onChangeText={setEmail}
        placeholder={t('auth.login.email_placeholder')}
        keyboardType="email-address"
        autoCorrect={false}
        spellCheck={false}
        error={errors.email}
        testID="login-email"
      />

      {/* Password */}
      <TextInput
        label={t('auth.login.password_label')}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoCorrect={false}
        spellCheck={false}
        error={errors.password}
        testID="login-password"
        autoComplete="off"
        textContentType="none"
        returnKeyType="go"
        onSubmitEditing={handleSubmit}
      />

      {/* Network Error Display */}
      {error && !ssoError && (
        <AuthError message={error?.message || t('auth.errors.network_error')} />
      )}

      {/* Submit Button */}
      <AuthSubmit>
        <Button
          title={t('auth.login.submit')}
          loading={isPending}
          onPress={handleSubmit}
          variant="primary"
          fullWidth
          disabled={!isFormValid() || isGoogleLoading || isAppleLoading}
          testID="login-submit"
        />
      </AuthSubmit>

      {/* Signup Link */}
      {invitation ? (
        <View style={styles.createAccount}>
          <Button
            title={t('auth.login.create_account')}
            variant="quiet"
            fullWidth
            onPress={handleSignupPress}
            testID="login-signup-link"
          />
        </View>
      ) : (
        <AuthSwitchLink
          prompt={t('auth.login.no_account')}
          action={t('auth.login.create_account')}
          onPress={handleSignupPress}
          testID="login-signup-link"
        />
      )}
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  createAccount: { marginTop: controlSpecs.gap },
});
