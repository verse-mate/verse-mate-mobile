/**
 * useDrawerFrame
 *
 * Where a bottom drawer sits and how wide it is, the same for every drawer:
 *
 * - Portrait (phone or tablet): the full width of the screen.
 * - Landscape: one centred column, `drawerSpecs.maxWidth` wide, so the page stays visible on
 *   both sides.
 * - Split view, for a drawer that belongs to a panel (`overPanel`): it covers one panel and
 *   nothing else. Which one is `drawerSpecs.splitViewSide`.
 *
 * Both top corners are round wherever the drawer sits.
 */

import { useWindowDimensions } from 'react-native';
import { useDeviceInfo } from '@/hooks/use-device-info';
import { drawerSpecs } from '@/theme/tokens';

export interface DrawerFrame {
  /** The drawer's width, or undefined when it fills the screen's width */
  width: number | undefined;
  /** How the overlay places the drawer across the screen */
  align: 'stretch' | 'center' | 'flex-start' | 'flex-end';
  /** Where the panel the drawer covers starts, from the screen's left edge; undefined otherwise */
  panelX: number | undefined;
}

export function useDrawerFrame({ overPanel = false }: { overPanel?: boolean } = {}): DrawerFrame {
  const { useSplitView, splitRatio, splitViewMode } = useDeviceInfo();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();

  if (overPanel && useSplitView) {
    // Only while that panel is on screen next to the other one
    if (drawerSpecs.splitViewSide === 'left' && splitViewMode === 'split') {
      return { width: windowWidth * splitRatio, align: 'flex-start', panelX: 0 };
    }
    if (drawerSpecs.splitViewSide === 'right' && splitViewMode !== 'left-full') {
      const width = windowWidth * (1 - splitRatio);
      return { width, align: 'flex-end', panelX: windowWidth - width };
    }
  }
  const isLandscape = windowWidth > windowHeight;
  if (isLandscape && windowWidth >= drawerSpecs.maxWidth + 2 * drawerSpecs.minGutter) {
    return { width: drawerSpecs.maxWidth, align: 'center', panelX: undefined };
  }
  return { width: undefined, align: 'stretch', panelX: undefined };
}
