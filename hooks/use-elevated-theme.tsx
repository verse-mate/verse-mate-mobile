/**
 * The theme for anything that sits on a floating surface: a drawer, a dialog, a popover, the menu.
 *
 * A floating surface is `colors.backgroundElevated`. What sits on it (buttons, boxes, fields, tab
 * tracks, search pills) must stand out from that surface, not from the page:
 *
 *   dark   the surface is the lightest grey; buttons are one step lighter still
 *   light  the surface is white; every fill on it is the one soft grey of a card, where a page's
 *          button is a step darker (it may sit on a card)
 *
 * A drawer or dialog asks for `useElevatedTheme()` where a page asks for `useTheme()`, and keeps
 * using the same colour names (`control`, `card`, `tabTrack`…). Shared pieces that appear both on
 * pages and in drawers (`Button`, the reading-plan parts) ask for `useSurfaceTheme()`, and the
 * drawer wraps them in `<ElevatedSurface>`.
 */

import { createContext, type ReactNode, useContext, useMemo } from 'react';
import { useTheme } from '@/contexts/ThemeContext';
import { getElevatedColors } from '@/theme/tokens';

const ElevatedContext = createContext(false);

export function useElevatedTheme() {
  const theme = useTheme();
  return useMemo(() => ({ ...theme, colors: getElevatedColors(theme.mode) }), [theme]);
}

/** The page theme, or the elevated one inside an `<ElevatedSurface>` */
export function useSurfaceTheme() {
  const elevated = useContext(ElevatedContext);
  const page = useTheme();
  const lifted = useElevatedTheme();
  return elevated ? lifted : page;
}

export function ElevatedSurface({ children }: { children: ReactNode }) {
  return <ElevatedContext.Provider value={true}>{children}</ElevatedContext.Provider>;
}
