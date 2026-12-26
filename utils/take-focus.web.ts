/** Moves the keyboard, and with it the screen reader, to a part of the page */

import type { HostInstance } from 'react-native';

export function takeFocus(part: HostInstance | null) {
  part?.focus();
}
