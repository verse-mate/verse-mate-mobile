/**
 * DrawerHeader
 *
 * The top of every drawer: the drag handle, then a row with the drawer's name as
 * a small gold label on the left and a round close button on the right. Spacing
 * comes from `drawerSpecs`, so every drawer lines up the same way: the close button
 * is as far from the drawer's top edge as from its right edge, with or without a handle.
 */

import type { ReactNode } from 'react';
import { type GestureResponderHandlers, StyleSheet, Text, View } from 'react-native';
import { Icon } from '@/components/ui/Icon';
import { Tappable } from '@/components/ui/Tappable';
import { useElevatedTheme } from '@/hooks/use-elevated-theme';
import { drawerSpecs, fontSizes, fontWeights, iconSizes, radii } from '@/theme/tokens';

/**
 * The drag handle alone, for a drawer that has no header row (the audio mini player). In a column
 * it centres itself; the drawer keeps it `drawerSpecs.handleTop` from its top edge.
 */
export function DrawerHandle() {
  const { colors } = useElevatedTheme();
  return <View style={[styles.handle, { backgroundColor: colors.edge }]} />;
}

export interface DrawerHeaderProps {
  /** The drawer's name, shown as a small gold label; a node replaces the label (the word card's headword) */
  title: ReactNode;
  /** Closes the drawer. Leave it out to hide the close button. */
  onClose?: () => void;
  /** Hide the handle for drawers that cannot be dragged, or where a library draws it */
  showHandle?: boolean;
  /** Set when a library draws the handle above this header: keeps the handle-to-title gap at `drawerSpecs.handleToTitle` */
  belowLibraryHandle?: boolean;
  /** Makes the header the drag area for swipe-to-close */
  panHandlers?: GestureResponderHandlers;
  /** An extra control shown before the close button */
  accessory?: ReactNode;
  /**
   * What the close button shows. A cross closes; the down chevron is for a drawer that folds
   * away into something still on screen (the audio player into its bar).
   */
  closeIcon?: 'close' | 'chevron-down';
  closeAccessibilityLabel?: string;
  closeTestID?: string;
  testID?: string;
}

export function DrawerHeader({
  title,
  onClose,
  showHandle = true,
  belowLibraryHandle = false,
  panHandlers,
  accessory,
  closeIcon = 'close',
  closeAccessibilityLabel = 'Close',
  closeTestID,
  testID,
}: DrawerHeaderProps) {
  const { colors } = useElevatedTheme();

  return (
    <View
      style={[
        styles.header,
        !showHandle &&
          (belowLibraryHandle ? styles.headerBelowLibraryHandle : styles.headerNoHandle),
      ]}
      testID={testID}
      {...panHandlers}
    >
      {showHandle && <DrawerHandle />}
      <View style={[styles.row, showHandle && styles.rowBelowHandle]}>
        {typeof title === 'string' ? (
          <Text style={[styles.title, { color: colors.goldText }]} numberOfLines={1}>
            {title}
          </Text>
        ) : (
          title
        )}
        <View style={styles.trailing}>
          {accessory}
          {onClose && (
            <Tappable
              style={[styles.closeButton, { backgroundColor: colors.control }]}
              onPress={onClose}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={closeAccessibilityLabel}
              testID={closeTestID}
            >
              <Icon name={closeIcon} size={iconSizes.control} color={colors.textPrimary} />
            </Tappable>
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingTop: drawerSpecs.handleTop,
  },
  headerNoHandle: {
    paddingTop: drawerSpecs.sidePadding,
  },
  headerBelowLibraryHandle: {
    paddingTop: drawerSpecs.handleToTitle,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: drawerSpecs.handleHeight,
    borderRadius: radii.full,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: drawerSpecs.labelToContent,
    minHeight: 32,
    paddingHorizontal: drawerSpecs.sidePadding,
  },
  rowBelowHandle: {
    marginTop: drawerSpecs.handleToTitle,
  },
  // 16 semibold gold: large enough to name the drawer, one step under a 20 heading in its content
  title: {
    flexShrink: 1,
    fontSize: fontSizes.body,
    fontWeight: fontWeights.semibold,
  },
  trailing: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: drawerSpecs.labelToContent,
  },
  closeButton: {
    width: 32,
    height: 32,
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
