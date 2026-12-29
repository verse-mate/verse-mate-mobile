import { AccessibilityInfo, Platform } from 'react-native';

const REGION_ID = 'app-announcements';
const READ_AFTER_MS = 100;
const HIDDEN =
  'position:fixed;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap';

function liveRegion(): HTMLElement {
  const present = document.getElementById(REGION_ID);
  if (present) return present;
  const region = document.createElement('div');
  region.id = REGION_ID;
  region.setAttribute('role', 'status');
  region.setAttribute('aria-live', 'polite');
  region.style.cssText = HIDDEN;
  document.body.appendChild(region);
  return region;
}

export function announce(message: string): void {
  if (Platform.OS !== 'web') {
    AccessibilityInfo.announceForAccessibility(message);
    return;
  }
  const region = liveRegion();
  region.textContent = '';
  setTimeout(() => {
    region.textContent = message;
  }, READ_AFTER_MS);
}
