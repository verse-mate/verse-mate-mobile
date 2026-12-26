/**
 * DialogBackdrop
 *
 * The page behind a dialog or a sheet: a tap on it closes. With an `accessibilityLabel` a screen
 * reader can use it too; without one it is skipped.
 */

import type { ReactNode } from 'react';
import { Pressable, StyleSheet } from 'react-native';

export interface DialogBackdropProps {
  onPress?: () => void;
  accessibilityLabel?: string;
  children?: ReactNode;
  testID?: string;
}

export function DialogBackdrop({ accessibilityLabel, ...rest }: DialogBackdropProps) {
  const spoken = accessibilityLabel !== undefined;
  return (
    <Pressable
      accessible={spoken}
      accessibilityLabel={accessibilityLabel}
      focusable={spoken}
      importantForAccessibility={spoken ? 'auto' : 'no'}
      style={StyleSheet.absoluteFill}
      {...rest}
    />
  );
}
