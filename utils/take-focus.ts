/** Moves the screen reader to a part of the screen */

import { AccessibilityInfo, type HostInstance } from 'react-native';

export function takeFocus(part: HostInstance | null) {
  if (part) AccessibilityInfo.sendAccessibilityEvent(part, 'focus');
}
