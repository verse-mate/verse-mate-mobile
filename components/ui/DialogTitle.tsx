/**
 * DialogTitle
 *
 * The title of a dialog or a sheet, read as a heading. On the web build it also takes the focus
 * when the dialog opens (`DialogTitle.web.tsx`): iOS and Android move theirs by themselves.
 */

import { Text, type TextProps } from 'react-native';

export function DialogTitle(props: TextProps) {
  return <Text accessibilityRole="header" {...props} />;
}
