import type React from 'react';
import { useState } from 'react';
import { TextInput as RNTextInput, StyleSheet, Text, View } from 'react-native';
import { Icon } from '@/components/ui/Icon';
import { Tappable } from '@/components/ui/Tappable';
import { useTheme } from '@/contexts/ThemeContext';
import { useInputFocus } from '@/hooks/use-input-focus';
import type { getColors } from '@/theme/tokens';
import {
  controlSpecs,
  fieldSurfaceOf,
  fontSizes,
  fontWeights,
  pageSpecs,
  spacing,
} from '@/theme/tokens';

/**
 * TextInput Component
 *
 * Reusable text input component for forms with label, error handling,
 * and password visibility toggle functionality.
 *
 * Features:
 * - Label positioned above input
 * - Rounded border styling matching design mockups
 * - The outline turns gold while the field is being typed in (red wins when there is an error)
 * - Error message display below input (red text)
 * - Password visibility toggle with eye icon (tan/gold color)
 * - Accessibility support
 */
export interface TextInputProps {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  secureTextEntry?: boolean;
  error?: string;
  testID?: string;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  keyboardType?: 'default' | 'email-address' | 'numeric' | 'phone-pad';
  autoCorrect?: boolean;
  spellCheck?: boolean;
  autoComplete?:
    | 'off'
    | 'email'
    | 'name'
    | 'password'
    | 'new-password'
    | 'username'
    | 'tel'
    | 'street-address'
    | 'postal-code'
    | 'cc-number'
    | 'cc-exp'
    | 'cc-csc';
  textContentType?:
    | 'none'
    | 'emailAddress'
    | 'name'
    | 'givenName'
    | 'familyName'
    | 'password'
    | 'newPassword'
    | 'telephoneNumber'
    | 'streetAddressLine1'
    | 'streetAddressLine2'
    | 'postalCode'
    | 'creditCardNumber';
  returnKeyType?: 'done' | 'go' | 'next' | 'send';
  onSubmitEditing?: () => void;
}

export const TextInput: React.FC<TextInputProps> = ({
  label,
  value,
  onChangeText,
  placeholder,
  secureTextEntry = false,
  error,
  testID,
  autoCapitalize = 'none',
  keyboardType = 'default',
  autoCorrect,
  spellCheck,
  autoComplete,
  textContentType,
  returnKeyType,
  onSubmitEditing,
}) => {
  const { colors } = useTheme();
  const styles = createStyles(colors);
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  const focus = useInputFocus();

  const togglePasswordVisibility = () => {
    setIsPasswordVisible(!isPasswordVisible);
  };

  return (
    <View style={styles.container}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.inputContainer}>
        <RNTextInput
          style={[
            styles.input,
            secureTextEntry && styles.inputWithEye,
            focus.focusStyle,
            error && styles.inputError,
          ]}
          {...focus.inputProps}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.textTertiary}
          secureTextEntry={
            secureTextEntry && !isPasswordVisible && process.env.EXPO_PUBLIC_APP_ENV !== 'e2e-test'
          }
          testID={testID}
          autoCapitalize={autoCapitalize}
          keyboardType={keyboardType}
          autoCorrect={autoCorrect}
          spellCheck={spellCheck}
          autoComplete={autoComplete}
          textContentType={textContentType}
          returnKeyType={returnKeyType}
          onSubmitEditing={onSubmitEditing}
          accessible={true}
          accessibilityLabel={label}
          accessibilityHint={error}
        />
        {secureTextEntry && (
          <Tappable
            style={styles.eyeIcon}
            onPress={togglePasswordVisibility}
            testID={`${testID}-toggle-visibility`}
            accessible={true}
            accessibilityRole="button"
            accessibilityLabel={isPasswordVisible ? 'Hide password' : 'Show password'}
          >
            <Icon
              name={isPasswordVisible ? 'eye-off-outline' : 'eye-outline'}
              size={pageSpecs.rowIconSize}
              color={colors.textSecondary}
            />
          </Tappable>
        )}
      </View>
      {error && <Text style={styles.errorText}>{error}</Text>}
    </View>
  );
};

const createStyles = (colors: ReturnType<typeof getColors>) =>
  StyleSheet.create({
    container: {
      marginBottom: pageSpecs.fieldGap,
    },
    label: {
      fontSize: fontSizes.bodySmall, // Slightly smaller label
      fontWeight: fontWeights.regular,
      color: colors.textSecondary,
      marginBottom: pageSpecs.fieldLabelGap,
    },
    inputContainer: {
      position: 'relative',
    },
    input: {
      borderWidth: 1,
      borderColor: colors.borderSecondary,
      borderRadius: controlSpecs.radius,
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.lg,
      fontSize: fontSizes.body,
      color: colors.textPrimary,
      minHeight: controlSpecs.height,
      ...fieldSurfaceOf(colors, colors.card),
    },
    inputError: {
      borderColor: colors.error,
    },
    // As tall as the field, so the eye is centred on the text's line whatever the field's height
    eyeIcon: {
      position: 'absolute',
      right: 0,
      top: 0,
      bottom: 0,
      width: controlSpecs.height,
      alignItems: 'center',
      justifyContent: 'center',
    },
    // Typed text stops before the eye
    inputWithEye: {
      paddingRight: controlSpecs.height,
    },
    errorText: {
      fontSize: fontSizes.bodySmall,
      color: colors.error,
      marginTop: spacing.xs,
    },
  });
