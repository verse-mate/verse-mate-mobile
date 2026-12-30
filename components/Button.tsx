import type React from 'react';
import { ActivityIndicator, Platform, Text } from 'react-native';
import { Tappable } from '@/components/ui/Tappable';
import { useSurfaceTheme } from '@/hooks/use-elevated-theme';
import { createButtonStyles } from '@/theme/recipes';

/**
 * Button Component
 * The app's text button: the gold main action (`primary`) and the grey button for everything
 * else (`quiet`).
 *
 * Styling lives in the Button recipe (`theme/recipes.ts`) — this component
 * is the rendering shell.
 *
 * - Pressed: fades, like every control (`Tappable`).
 * - `disabled`: fades to the disabled opacity and takes no taps.
 * - `loading`: a spinner replaces the label and the button takes no taps, at its full colour, so
 *   the screen does not jump while a request is on its way. On the web it stays focused.
 */
export interface ButtonProps {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  variant?: 'primary' | 'quiet' | 'outlineGold';
  fullWidth?: boolean;
  accessibilityHint?: string;
  testID?: string;
}

const DISABLING_DROPS_FOCUS = Platform.OS === 'web';

export const Button: React.FC<ButtonProps> = ({
  title,
  onPress,
  disabled = false,
  loading = false,
  variant = 'primary',
  fullWidth = false,
  accessibilityHint,
  testID,
}) => {
  // On a page, the page's colours; inside a drawer or dialog, the ones for a floating surface
  const theme = useSurfaceTheme();
  const styles = createButtonStyles(theme);
  const label = styles[`${variant}Text`];

  return (
    <Tappable
      style={[
        styles.button,
        styles[variant],
        disabled && !loading && styles.buttonDisabled,
        fullWidth && styles.fullWidth,
      ]}
      onPress={loading ? undefined : onPress}
      disabled={disabled || (loading && !DISABLING_DROPS_FOCUS)}
      aria-busy={loading}
      testID={testID}
      accessible={true}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
    >
      {loading ? (
        <ActivityIndicator color={label.color} testID={testID ? `${testID}-spinner` : undefined} />
      ) : (
        <Text style={[styles.text, label]}>{title}</Text>
      )}
    </Tappable>
  );
};
