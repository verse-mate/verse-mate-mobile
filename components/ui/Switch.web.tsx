/**
 * Switch (web)
 *
 * The app's switch drawn as on iOS. With `onValueChange` it is the control. Without it, it only
 * shows the state of a row that is the switch itself, so the row is one tab stop.
 */

import { StyleSheet, type SwitchProps, View } from 'react-native';
import { Tappable } from '@/components/ui/Tappable';
import { useTheme } from '@/contexts/ThemeContext';
import { interaction, radii } from '@/theme/tokens';

const TRACK = { width: 51, height: 31 };
const KNOB_GAP = 2;

export function Switch({
  value = false,
  onValueChange,
  disabled,
  accessibilityLabel,
  testID,
}: SwitchProps) {
  const { colors, mode } = useTheme();
  const on = value === true;
  const knob = mode === 'dark' ? (on ? colors.onGold : colors.textSecondary) : colors.white;
  const picture = (
    <View
      style={[
        styles.track,
        on ? styles.on : styles.off,
        { backgroundColor: on ? colors.gold : colors.switchTrack },
      ]}
    >
      <View style={[styles.knob, { backgroundColor: knob }]} />
    </View>
  );
  if (!onValueChange) return picture;
  return (
    <Tappable
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      aria-checked={on}
      disabled={disabled}
      dimWhenDisabled
      onPress={() => onValueChange(!on)}
      style={styles.reach}
      testID={testID}
    >
      {picture}
    </Tappable>
  );
}

const styles = StyleSheet.create({
  reach: {
    height: interaction.minTapSize,
    marginVertical: (TRACK.height - interaction.minTapSize) / 2,
    justifyContent: 'center',
  },
  track: {
    ...TRACK,
    flexDirection: 'row',
    padding: KNOB_GAP,
    borderRadius: radii.full,
  },
  on: { justifyContent: 'flex-end' },
  off: { justifyContent: 'flex-start' },
  knob: {
    width: TRACK.height - KNOB_GAP * 2,
    height: TRACK.height - KNOB_GAP * 2,
    borderRadius: radii.full,
  },
});
