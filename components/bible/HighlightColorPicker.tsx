/**
 * HighlightColorPicker Component
 *
 * The nine highlight colours as a 3 x 3 grid of wide swatches that fills the drawer's width, so
 * the swatches line up with the buttons under them instead of floating with wide gaps between.
 *
 * Features:
 * - 9 swatches in 3 rows of 3, each a third of the width
 * - The chosen colour has a tick in whichever ink reads on it and a ring set off from the swatch by a thin gap, so the
 *   selection reads on every colour (a white frame and tick disappeared on yellow)
 * - Haptic feedback on color selection
 * - Touch targets taller than 44pt
 * - Theme-aware color previews (brighter colors in dark mode)
 *
 * @see Spec: .agent-os/specs/2025-11-06-highlight-feature/spec.md (lines 54-75)
 *
 * @example
 * ```tsx
 * <HighlightColorPicker
 *   selectedColor="yellow"
 *   onColorSelect={(color) => console.log(color)}
 * />
 * ```
 */

import * as Haptics from 'expo-haptics';
import { StyleSheet, View } from 'react-native';
import { Icon } from '@/components/ui/Icon';
import { Tappable } from '@/components/ui/Tappable';
import {
  getHighlightColor,
  HIGHLIGHT_COLOR_ORDER,
  type HighlightColor,
} from '@/constants/highlight-colors';
import { useElevatedTheme } from '@/hooks/use-elevated-theme';
import { readableInk } from '@/theme/contrast';
import { controlSpecs, iconSizes } from '@/theme/tokens';

/** Swatches per row: three, so each column lines up with one of the three buttons under it */
const COLUMNS = 3;
/** Height of a swatch: lower than a button, since it carries no label */
const SWATCH_HEIGHT = 44;
/** Width of the selection ring, and of the gap between the ring and the swatch */
const RING = 2;

/**
 * Props for HighlightColorPicker component
 */
export interface HighlightColorPickerProps {
  /**
   * The colour shown as chosen, if any. Leave it out when nothing is applied yet: a creating sheet
   * that showed yellow ticked read as "already highlighted yellow" (Andy, 2026-11-02).
   */
  selectedColor?: HighlightColor;
  /** Callback when color is selected */
  onColorSelect: (color: HighlightColor) => void;
}

const ROWS: HighlightColor[][] = [];
for (let index = 0; index < HIGHLIGHT_COLOR_ORDER.length; index += COLUMNS) {
  ROWS.push(HIGHLIGHT_COLOR_ORDER.slice(index, index + COLUMNS));
}

/**
 * Color picker component for highlight selection
 */
export function HighlightColorPicker({ selectedColor, onColorSelect }: HighlightColorPickerProps) {
  const { colors, mode } = useElevatedTheme();

  /**
   * Handle color button press
   */
  const handleColorPress = async (color: HighlightColor) => {
    // Haptic feedback on press
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onColorSelect(color);
  };

  return (
    <View style={styles.container}>
      {ROWS.map((row) => (
        <View key={row[0]} style={styles.row}>
          {row.map((color) => {
            const selected = selectedColor === color;
            const swatch = getHighlightColor(color, mode);
            return (
              <Tappable
                key={color}
                // The ring is always there (transparent until chosen), so nothing moves on select
                style={[styles.ring, selected && { borderColor: colors.textPrimary }]}
                onPress={() => handleColorPress(color)}
                testID={`color-button-${color}`}
                accessibilityRole="button"
                accessibilityLabel={`${color} highlight color`}
                accessibilityState={{ selected }}
              >
                <View style={[styles.swatch, { backgroundColor: swatch }]}>
                  {selected && (
                    <Icon
                      name="checkmark"
                      size={iconSizes.header}
                      color={readableInk(swatch, colors.onGold, colors.white)}
                      testID={`checkmark-${color}`}
                    />
                  )}
                </View>
              </Tappable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: controlSpecs.gap - RING * 2,
    // The transparent ring and its gap surround every swatch; pull them back so the colours
    // themselves line up with the drawer's side margin and sit one button gap apart
    margin: -RING * 2,
  },
  row: {
    flexDirection: 'row',
    gap: controlSpecs.gap - RING * 2,
  },
  ring: {
    flex: 1,
    height: SWATCH_HEIGHT + RING * 4,
    padding: RING,
    borderWidth: RING,
    borderColor: 'transparent',
    borderRadius: controlSpecs.radius + RING * 2,
  },
  swatch: {
    flex: 1,
    borderRadius: controlSpecs.radius,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
