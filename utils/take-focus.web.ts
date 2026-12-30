/** Moves the keyboard, and with it the screen reader, to a part of the page */

import type { HostInstance } from 'react-native';

/** What a text needs to be able to take the focus without being a tab stop */
export const CAN_TAKE_FOCUS: { tabIndex: -1 } | null = { tabIndex: -1 };

export function takeFocus(part: HostInstance | null) {
  part?.focus();
}
