/**
 * DialogBackdrop (web)
 *
 * Answers the mouse and never the keyboard. A `Pressable` can always take the focus on the web, so
 * the dialog opened with the focus on this invisible, page-sized box. Escape closes the dialog.
 */

import { StyleSheet, View } from 'react-native';
import type { DialogBackdropProps } from './DialogBackdrop';

export function DialogBackdrop({ onPress, children, testID }: DialogBackdropProps) {
  return (
    <View
      aria-hidden
      style={StyleSheet.absoluteFill}
      testID={testID}
      {...({ onClick: onPress } as object)}
    >
      {children}
    </View>
  );
}
