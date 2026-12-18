/**
 * BlurredBackdrop
 *
 * What a drawer puts behind itself: the page is blurred, with a light dim on top
 * (part of colors.backdrop) so the drawer reads clearly against it. Fill a backdrop
 * container with it, and fade that container in and out with the drawer.
 *
 * iOS blurs natively. On Android, expo-blur draws no blur by default, so the page is
 * only dimmed there, as it was before.
 */
import { BlurView } from 'expo-blur';
import { StyleSheet, View } from 'react-native';
import { useTheme } from '@/contexts/ThemeContext';

/** Blur strength (expo-blur intensity, 0–100). */
const BLUR_INTENSITY = 24;
/** How much of colors.backdrop stays on top of the blur. */
const DIM_OPACITY = 0.6;

export function BlurredBackdrop() {
  const { colors, mode } = useTheme();
  return (
    <>
      <BlurView
        intensity={BLUR_INTENSITY}
        tint={mode === 'dark' ? 'dark' : 'light'}
        style={StyleSheet.absoluteFill}
      />
      <View
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: colors.backdrop, opacity: DIM_OPACITY },
        ]}
      />
    </>
  );
}
