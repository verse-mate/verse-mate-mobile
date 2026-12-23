/**
 * VerseJumpButton
 *
 * Floating action button + verse-number grid modal. Used by the By Line
 * explanation tab so readers can jump to a specific verse instead of scrolling
 * through long chapters (e.g. Psalm 119, 176 verses).
 *
 * @see verse-mate-mobile issue #77
 */

import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurredBackdrop } from '@/components/ui/BlurredBackdrop';
import { DrawerHeader } from '@/components/ui/DrawerHeader';
import { Icon } from '@/components/ui/Icon';
import { MODAL_ORIENTATIONS } from '@/constants/modal';
import { useElevatedTheme } from '@/hooks/use-elevated-theme';
import { useModalSideInsets } from '@/hooks/use-modal-side-insets';
import { floatingEdge } from '@/theme/recipes';
import {
  animationDurations,
  controlSpecs,
  drawerSpecs,
  fontSizes,
  fontWeights,
  type getColors,
  getFabSpecs,
  getShadows,
  iconSizes,
  interaction,
  shapeSpecs,
  spacing,
  type ThemeMode,
} from '@/theme/tokens';

export interface VerseJumpButtonProps {
  /** Ordered list of verse numbers available in the By Line view */
  verses: number[];
  /** Called with the chosen verse number after the modal closes */
  onSelect: (verseNumber: number) => void;
  /**
   * Drives the fade-in/out animation. Mirrors the scroll-arrow auto-hide so
   * the pill disappears on idle and reappears on scroll/tap (VERA-39). Only
   * the visual chrome (gold circle + icon + label) fades — the outer hit area
   * stays a static View so taps on the faded pill still open the verse picker
   * on web (VER-102). Reanimated's parent-opacity suppresses pointer events
   * on web Pressables (VER-46), so the animated wrapper must live inside the
   * Pressable, not around it.
   */
  visible?: boolean;
  /**
   * Distance from the parent's bottom edge in dp. Defaults to mobile portrait
   * stacking (above the chapter-nav FAB row + progress bar). Split-view /
   * desktop panels have no chapter-nav row below the byline ScrollView, so
   * the host passes a tighter value (typically `spacing.lg`).
   */
  bottomOffset?: number;
  /**
   * Called when the user taps the pill. Lets the host reset its auto-hide
   * timer so the verse-jump pill and scroll arrows re-show together.
   */
  onInteraction?: () => void;
  /** Test id prefix; sub-elements append a suffix (verse cells, backdrop, modal) */
  testID?: string;
}

const HAPTICS_ENABLED = Platform.OS !== 'web';

function triggerHaptic() {
  if (!HAPTICS_ENABLED) return;
  // Fire-and-forget; failures are non-fatal in tests.
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

export function VerseJumpButton({
  verses,
  onSelect,
  visible = true,
  bottomOffset,
  onInteraction,
  testID = 'verse-jump-button',
}: VerseJumpButtonProps) {
  const { mode, colors } = useElevatedTheme();
  const [open, setOpen] = useState(false);
  const bottomInset = useSafeAreaInsets().bottom;
  const modalSideInsets = useModalSideInsets();
  // The number tiles fill the sheet's width: as many columns as fit at the least tile size, then
  // each tile grows to share out what is left, so both sides line up with the sheet's margins
  const gridWidth = useWindowDimensions().width - drawerSpecs.sidePadding * 2;
  const columns = Math.max(1, Math.floor((gridWidth + CELL_GAP) / (CELL_MIN + CELL_GAP)));
  const cellSize = Math.floor((gridWidth - CELL_GAP * (columns - 1)) / columns);
  const styles = createStyles(mode, colors, bottomOffset, bottomInset, cellSize);

  // Mirror FloatingActionButtons fade — only the inner chrome animates so the
  // outer hit area remains tappable at opacity 0 (VERA-39 / VER-102).
  const opacity = useSharedValue(visible ? 1 : 0);
  useEffect(() => {
    opacity.value = withTiming(visible ? 1 : 0, {
      duration: animationDurations.normal,
    });
  }, [visible, opacity]);
  const animatedStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));

  if (verses.length === 0) return null;

  const handleOpen = () => {
    triggerHaptic();
    onInteraction?.();
    setOpen(true);
  };

  const handleClose = () => setOpen(false);

  const handleSelect = (verseNumber: number) => {
    triggerHaptic();
    setOpen(false);
    // Defer to the next tick so the modal can dismiss before the scroll
    // animation begins — feels smoother on iOS.
    setTimeout(() => onSelect(verseNumber), 0);
  };

  return (
    <>
      {/* Static container so the hit area stays interactive at any opacity.
          On web, Reanimated's parent-opacity suppresses pointer events on
          child Pressables (VER-46). Only the visual chrome inside fades. */}
      <View style={styles.fabContainer}>
        <Pressable
          onPress={handleOpen}
          style={styles.fabHitArea}
          accessibilityLabel="Jump to verse"
          accessibilityRole="button"
          accessibilityHint="Open the list of verses to jump to one in the By Line view"
          testID={testID}
        >
          {({ pressed }) => (
            <Animated.View style={[styles.fab, pressed && styles.fabPressed, animatedStyle]}>
              <Icon name="list" size={iconSizes.control} color={colors.onGold} />
              <Text style={styles.fabLabel} accessibilityElementsHidden>
                Verse
              </Text>
            </Animated.View>
          )}
        </Pressable>
      </View>
      <Modal
        supportedOrientations={MODAL_ORIENTATIONS}
        visible={open}
        animationType="fade"
        transparent
        onRequestClose={handleClose}
        testID={`${testID}-modal`}
      >
        <Pressable
          style={[styles.backdrop, modalSideInsets]}
          onPress={handleClose}
          accessibilityLabel="Close verse list"
          testID={`${testID}-backdrop`}
        >
          <BlurredBackdrop />
          {/* Inner pressable swallows taps so the sheet doesn't close. */}
          <Pressable style={styles.sheet} onPress={() => {}}>
            <DrawerHeader title="Jump to verse" onClose={handleClose} />
            <ScrollView
              style={styles.gridScroll}
              contentContainerStyle={styles.grid}
              showsVerticalScrollIndicator={false}
            >
              {verses.map((verseNumber) => (
                <Pressable
                  key={verseNumber}
                  onPress={() => handleSelect(verseNumber)}
                  style={({ pressed }) => [styles.cell, pressed && styles.cellPressed]}
                  accessibilityLabel={`Jump to verse ${verseNumber}`}
                  accessibilityRole="button"
                  testID={`${testID}-verse-${verseNumber}`}
                >
                  <Text style={styles.cellText}>{verseNumber}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const CELL_MIN = 48;
const CELL_GAP = spacing.xs;

const createStyles = (
  mode: ThemeMode,
  colors: ReturnType<typeof getColors>,
  bottomOffset: number | undefined,
  bottomInset: number,
  cellSize: number
) => {
  // The same circle as the chapter arrows, so the two read as one set of controls
  const fab = getFabSpecs(mode);
  const FAB_SIZE = fab.size;
  return StyleSheet.create({
    // Static positioning wrapper — never animated, so the hit area underneath
    // stays interactive at opacity 0 (VER-102, mirrors FloatingActionButtons).
    fabContainer: {
      position: 'absolute',
      // Same distance from the edge as the next-chapter arrow, so the centres line up
      right: fab.sideOffset,
      // Straight above the next-chapter arrow, one button gap away (phone portrait path
      // through ChapterPage). Hosts without a chapter-nav row beneath the ScrollView
      // (split-view / desktop right panel, plan reading) override via bottomOffset.
      bottom: bottomOffset ?? fab.bottomOffset + fab.size + spacing.md,
      width: FAB_SIZE,
      height: FAB_SIZE,
    },
    // Hit area for the Pressable — full FAB footprint, always active.
    fabHitArea: {
      width: FAB_SIZE,
      height: FAB_SIZE,
    },
    fab: {
      width: FAB_SIZE,
      height: FAB_SIZE,
      borderRadius: fab.borderRadius,
      backgroundColor: fab.backgroundColor,
      justifyContent: 'center',
      alignItems: 'center',
      ...getShadows(mode).floating,
    },
    fabPressed: {
      opacity: interaction.pressedOpacity,
    },
    // Icon and word sit as one centred stack inside the circle
    fabLabel: {
      marginTop: -2,
      fontSize: fontSizes.caption,
      lineHeight: 14,
      color: colors.onGold,
      fontWeight: fontWeights.semibold,
    },
    backdrop: {
      flex: 1,
      justifyContent: 'flex-end',
    },
    sheet: {
      backgroundColor: colors.backgroundElevated,
      borderTopLeftRadius: shapeSpecs.drawerRadius,
      borderTopRightRadius: shapeSpecs.drawerRadius,
      ...floatingEdge(colors, 'bottom'),
      paddingBottom: Math.max(bottomInset, drawerSpecs.bottomGap),
      maxHeight: '70%',
    },
    gridScroll: {
      flexGrow: 0,
      marginTop: drawerSpecs.titleToContent,
    },
    grid: {
      paddingHorizontal: drawerSpecs.sidePadding,
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: CELL_GAP,
    },
    cell: {
      width: cellSize,
      height: cellSize,
      // The same number tile as in the chapter picker: button corners, grey fill
      borderRadius: controlSpecs.radius,
      backgroundColor: colors.control,
      justifyContent: 'center',
      alignItems: 'center',
    },
    cellPressed: {
      backgroundColor: colors.gold,
    },
    cellText: {
      fontSize: fontSizes.body,
      fontWeight: fontWeights.regular,
      color: colors.textPrimary,
    },
  });
};
