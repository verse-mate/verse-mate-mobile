/**
 * Avatar Component
 *
 * Displays user profile picture, or an icon when there is none or it does not load.
 */

import { type ReactElement, useState } from 'react';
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
  /** Shown in place of the icon */
  fallback?: ReactElement;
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
  fallback,
  borderColor,
  testID,
}: AvatarProps) {
  const { colors } = useTheme();
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const borderStyle = borderColor ? { borderWidth: 2, borderColor } : {};
  // Placeholder fill: behind the fallback icon, and behind the picture while it loads
  const fillStyle = { backgroundColor: colors.control };

  if (!url || url === failedUrl) {
    if (fallback) return fallback;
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
      onError={() => setFailedUrl(url)}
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
