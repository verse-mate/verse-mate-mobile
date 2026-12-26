import { AccessibilityInfo } from 'react-native';

/** Has the screen reader say something that changed without the focus moving */
export function announce(message: string): void {
  AccessibilityInfo.announceForAccessibility(message);
}
