import { Ionicons } from '@expo/vector-icons';
import { useEffect } from 'react';
import { StyleSheet, Text, useWindowDimensions } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/contexts/ThemeContext';
import { useDeviceInfo } from '@/hooks/use-device-info';
import { fontSizes, fontWeights, spacing } from '@/theme/tokens';

interface ToastProps {
  visible: boolean;
  message: string;
  onHide?: () => void;
  duration?: number;
  icon?: keyof typeof Ionicons.glyphMap;
}

export function Toast({
  visible,
  message,
  onHide,
  duration = 2000,
  icon = 'checkmark-circle',
}: ToastProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { useSplitView, splitRatio, splitViewMode } = useDeviceInfo();
  const { width: windowWidth } = useWindowDimensions();

  useEffect(() => {
    if (visible && onHide) {
      const timer = setTimeout(onHide, duration);
      return () => clearTimeout(timer);
    }
  }, [visible, duration, onHide]);

  if (!visible) return null;

  // Calculate horizontal position for split view
  // In split view, center toast on the left panel (Bible content)
  const leftPanelWidth =
    useSplitView && splitViewMode !== 'left-full' ? windowWidth * splitRatio : windowWidth;

  const horizontalPosition =
    useSplitView && splitViewMode !== 'left-full'
      ? { left: leftPanelWidth / 2, marginLeft: -150 } // Center on left panel (assuming ~300px toast width)
      : { alignSelf: 'center' as const }; // Center on full screen

  return (
    <Animated.View
      style={[
        styles.container,
        {
          backgroundColor: colors.textPrimary, // High contrast
          bottom: insets.bottom + 120, // Floating at bottom
        },
        horizontalPosition,
        { maxWidth: leftPanelWidth - spacing.lg * 2 },
      ]}
      entering={FadeIn}
      exiting={FadeOut}
      pointerEvents="none" // Non-blocking
    >
      <Ionicons name={icon} size={24} color={colors.background} />
      <Text style={[styles.text, { color: colors.background }]}>{message}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    alignSelf: 'center',
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderRadius: 30,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 5,
    zIndex: 9999,
  },
  text: {
    flexShrink: 1,
    fontSize: fontSizes.body,
    fontWeight: fontWeights.medium,
  },
});
