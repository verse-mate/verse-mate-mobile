/**
 * Switch
 *
 * The app's on/off switch: the system switch in VerseMate's colours, set once here.
 *
 *   on   gold track; the knob is the dark ink used on gold (white on the light theme)
 *   off  the control grey; a light knob, so it is still easy to see
 *
 * It takes the system switch's props. Give it an `accessibilityLabel` unless the row around it is
 * the switch for screen readers.
 */

import { Platform, type SwitchProps, Switch as SystemSwitch } from 'react-native';
import { useTheme } from '@/contexts/ThemeContext';

export function Switch({ value, trackColor, thumbColor, ...rest }: SwitchProps) {
  const { colors, mode } = useTheme();
  const knob = mode === 'dark' ? (value ? colors.onGold : colors.textSecondary) : colors.white;

  return (
    <SystemSwitch
      value={value}
      trackColor={trackColor ?? { false: colors.switchTrack, true: colors.gold }}
      // iOS paints the "off" track from this, not from `trackColor.false`
      ios_backgroundColor={trackColor?.false ?? colors.switchTrack}
      thumbColor={thumbColor ?? knob}
      {...(Platform.OS === 'web' ? { activeThumbColor: thumbColor ?? knob } : null)}
      {...rest}
    />
  );
}
