/** Moves the screen reader to a part of the screen */

import { AccessibilityInfo, type HostInstance } from 'react-native';

/** What a text needs to be able to take the focus: only the web asks for something */
export const CAN_TAKE_FOCUS: { tabIndex: -1 } | null = null;

export function takeFocus(part: HostInstance | null) {
  if (part) AccessibilityInfo.sendAccessibilityEvent(part, 'focus');
}
