/**
 * useModalSideInsets
 *
 * Side padding for whatever opens in its own window: a drawer, a dialog, the menu.
 *
 * Pages keep clear of the side safe-area insets once, in the root layout (iPhone Duo's system rail,
 * the notch on a landscape iPhone). An RN `<Modal>` is a separate window, so that padding does not
 * reach it, and a drawer ran under the Duo's camera and Wi-Fi indicator.
 *
 * A drawer or a dialog keeps clear of them as a whole: it ends where the page behind it ends. Put
 * the result on the modal's outer view, the one that fills the window and places the drawer:
 *
 *   const modalSideInsets = useModalSideInsets();
 *   <Modal …>
 *     <View style={[styles.overlay, modalSideInsets]}>
 *
 * A dialog's backdrop already pads its sides: pass that padding in, `useModalSideInsets(spacing.xl)`.
 * A drawer that is positioned absolutely (`left: 0, right: 0`) takes no padding from its outer
 * view; it takes `useModalSheetSides()` in place of its `left` and `right`.
 *
 * Not for a drawer drawn as a plain overlay inside a page: the root layout already insets that.
 */

import { useMemo } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export interface ModalSideInsets {
  paddingLeft: number;
  paddingRight: number;
}

/**
 * @param ownPadding What the view already pads its sides with (a dialog's backdrop does). The
 *   result replaces that side padding, so it is added in rather than lost.
 */
export function useModalSideInsets(ownPadding = 0): ModalSideInsets {
  const { left, right } = useSafeAreaInsets();
  return useMemo(
    () => ({ paddingLeft: ownPadding + left, paddingRight: ownPadding + right }),
    [ownPadding, left, right]
  );
}

/** The same insets as `left` and `right`, for a drawer that is positioned absolutely */
export function useModalSheetSides(): { left: number; right: number } {
  const { left, right } = useSafeAreaInsets();
  return useMemo(() => ({ left, right }), [left, right]);
}
