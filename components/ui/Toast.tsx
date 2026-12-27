/**
 * Toast
 *
 * A short message about something that just happened ("Copied", "Couldn't start the plan"). It
 * slides in under the status bar, stays a few seconds and leaves on its own; a tap sends it away
 * sooner. It never asks a question: a decision is a dialog, and a state that lasts (an empty page,
 * no connection) is shown on the page itself.
 *
 * Three kinds, told apart by the icon only, so the card itself stays the same quiet surface:
 *   success  a gold tick          something worked
 *   error    a red warning mark   something failed; stays longer and gives an error haptic
 *   info     a grey "i"           a notice, or work that is still going on
 *
 * Use it through `useToast().showToast(message, { kind })` (`contexts/ToastContext.tsx`). It is
 * read out to screen readers when they finish what they are saying, and on iOS it is drawn above open drawers and
 * dialogs, so a message is not lost behind them.
 */

import * as Haptics from 'expo-haptics';
import { Fragment, useEffect } from 'react';
import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FullWindowOverlay } from 'react-native-screens';
import { Icon, type IconName } from '@/components/ui/Icon';
import { Private } from '@/components/ui/Private';
import { useTheme } from '@/contexts/ThemeContext';
import { useDeviceInfo } from '@/hooks/use-device-info';
import {
  controlSpecs,
  getShadows,
  iconSizes,
  pageSpecs,
  radii,
  spacing,
  typography,
} from '@/theme/tokens';
import { announce } from '@/utils/announce';

export type ToastKind = 'success' | 'error' | 'info';

/** How long each kind stays: a failure is read more slowly than a "Copied" */
export const TOAST_DURATION: Record<ToastKind, number> = {
  success: 2500,
  info: 3000,
  error: 4000,
};

const ICON: Record<ToastKind, IconName> = {
  success: 'checkmark-circle',
  error: 'alert-circle',
  info: 'information-circle-outline',
};

/** Never wider than this, however wide the screen */
const MAX_WIDTH = 480;

// Above open drawers and dialogs on iOS; elsewhere the root view is already on top of the screen
const Layer = Platform.OS === 'ios' ? FullWindowOverlay : Fragment;

// A page of the web build scrolls inside itself, so the layer stays with the window
const OVER_THE_PAGE = Platform.OS === 'web' ? ({ position: 'fixed' } as object) : null;

interface ToastProps {
  visible: boolean;
  message: string;
  kind?: ToastKind;
  /** Milliseconds; the default depends on the kind */
  duration?: number;
  onHide?: () => void;
  /** The message names a person: it stays out of the screen recordings */
  masked?: boolean;
  /** Changes with every new message, so a second message restarts the clock */
  id?: number;
}

export function Toast({
  visible,
  message,
  kind = 'success',
  duration,
  onHide,
  masked = false,
  id,
}: ToastProps) {
  const { colors, mode } = useTheme();
  const insets = useSafeAreaInsets();
  const { useSplitView, splitRatio, splitViewMode } = useDeviceInfo();
  const { width: windowWidth } = useWindowDimensions();
  const stay = duration ?? TOAST_DURATION[kind];

  // biome-ignore lint/correctness/useExhaustiveDependencies: `id` and `message` restart the clock for a new message
  useEffect(() => {
    if (!visible || !onHide) return;
    const timer = setTimeout(onHide, stay);
    return () => clearTimeout(timer);
  }, [visible, stay, onHide, id, message]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `id` announces a repeated message again
  useEffect(() => {
    if (!visible || !message) return;
    announce(message);
    if (kind === 'error') {
      // A device without haptics (or a test) must not turn a message into a crash
      Promise.resolve()
        .then(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error))
        .catch(() => {});
    }
  }, [visible, message, kind, id]);

  if (!visible) return null;

  const Words = masked ? Private : View;

  // In split view the message belongs to the reading panel on the left
  const paneWidth =
    useSplitView && splitViewMode !== 'left-full' ? windowWidth * splitRatio : windowWidth;
  const width = Math.min(paneWidth - pageSpecs.sidePadding * 2, MAX_WIDTH);
  const tint =
    kind === 'success' ? colors.gold : kind === 'error' ? colors.error : colors.textSecondary;

  return (
    <Layer>
      <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, OVER_THE_PAGE]}>
        <Animated.View
          key={id}
          entering={FadeInUp.duration(220)}
          exiting={FadeOutUp.duration(180)}
          style={[
            styles.toast,
            getShadows(mode).floating,
            {
              top: insets.top + spacing.sm,
              left: (paneWidth - width) / 2,
              width,
              backgroundColor: colors.toast,
              borderColor: colors.border,
            },
          ]}
        >
          <Pressable
            onPress={onHide}
            style={styles.row}
            accessibilityRole={Platform.OS === 'web' ? undefined : 'alert'}
            accessibilityLabel={message}
            testID="toast"
          >
            <Icon
              name={ICON[kind]}
              size={iconSizes.control}
              color={tint}
              knockout={colors.onGold}
            />
            <Words style={styles.words}>
              <Text style={[styles.text, { color: colors.textPrimary }]}>{message}</Text>
            </Words>
          </Pressable>
        </Animated.View>
      </View>
    </Layer>
  );
}

const styles = StyleSheet.create({
  toast: {
    position: 'absolute',
    borderRadius: radii.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: controlSpecs.height,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  words: {
    flex: 1,
  },
  text: typography.label,
});
