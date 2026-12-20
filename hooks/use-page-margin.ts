/**
 * usePageMargin
 *
 * The side margin of a reading page: `pageSpecs.sidePadding` on a phone, the wider
 * `pageSpecs.sidePaddingTablet` once the window is tablet-sized. It goes by the window, not the
 * hardware, so a tablet app squeezed into a narrow window keeps the phone margin.
 */

import { useWindowDimensions } from 'react-native';
import { pageSpecs } from '@/theme/tokens';
import { BREAKPOINTS } from '@/utils/device-detection';

/** A tablet-sized window, whichever way it is turned */
export function useTabletWindow(): boolean {
  const { width, height } = useWindowDimensions();
  return Math.min(width, height) >= BREAKPOINTS.IPAD_MIN_WIDTH;
}

export function usePageMargin(): number {
  return useTabletWindow() ? pageSpecs.sidePaddingTablet : pageSpecs.sidePadding;
}
