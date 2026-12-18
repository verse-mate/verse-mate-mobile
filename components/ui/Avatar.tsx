/**
 * Avatar Component
 *
 * Displays user profile picture with fallback to icon.
 * Automatically handles image loading and errors.
 */

import { Image, StyleSheet, View } from 'react-native';
import { Icon, type IconName } from '@/components/ui/Icon';
import { useTheme } from '@/contexts/ThemeContext';

interface AvatarProps {
  /** Profile picture URL (from SSO provider) */
  url?: string | null;
  /** Size of avatar in pixels */
  size?: number;
  /** Fallback icon name */
  fallbackIcon?: IconName;
  /** Custom border color */
  borderColor?: string;
  /** Test ID for testing */
  testID?: string;
}

/**
 * Avatar component with automatic fallback
 *
 * @example
 * ```tsx
 * // With profile picture
 * <Avatar url={user.imageSrc} size={48} />
 *
 * // Without profile picture (shows fallback)
 * <Avatar size={48} />
 * ```
 */
export function Avatar({
  url,
  size = 40,
  fallbackIcon = 'person',
  borderColor,
  testID,
}: AvatarProps) {
  const { colors } = useTheme();
  const borderStyle = borderColor ? { borderWidth: 2, borderColor } : {};
  // Placeholder fill: behind the fallback icon, and behind the picture while it loads
  const fillStyle = { backgroundColor: colors.control };

  // Show fallback if no URL
  if (!url) {
    return (
      <View
        style={[
          styles.fallback,
          fillStyle,
          { width: size, height: size, borderRadius: size / 2 },
          borderStyle,
        ]}
        testID={testID || 'avatar-fallback'}
      >
        <Icon name={fallbackIcon} size={size * 0.6} color={colors.textSecondary} />
      </View>
    );
  }

  return (
    <Image
      source={{ uri: url }}
      style={[fillStyle, { width: size, height: size, borderRadius: size / 2 }, borderStyle]}
      testID={testID || 'avatar-image'}
    />
  );
}

const styles = StyleSheet.create({
  fallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
