/**
 * Tappable
 *
 * The one way a control answers a touch. Anything a finger can press (a button, a row, an icon,
 * a tab, a chip) is a `Tappable`: it fades to `interaction.pressedOpacity` while the finger is
 * down and comes back when it lifts, so every control in the app answers the same way.
 *
 * It is a `Pressable` with that feedback added, and takes the same props. Two extras:
 *  - `feedback="none"` for something that must not fade (a backdrop, a control with its own
 *    pressed look);
 *  - `dimWhenDisabled` to show `interaction.disabledOpacity` while `disabled` is set. Off by
 *    default, because many controls are disabled only for the moment a request takes and should
 *    not flicker.
 *
 * A style function still works: `style={({ pressed }) => …}`; the fade is added on top.
 */

import type { Ref } from 'react';
import {
  Pressable,
  type PressableProps,
  type PressableStateCallbackType,
  type StyleProp,
  type ViewInstance,
  type ViewStyle,
} from 'react-native';
import { interaction } from '@/theme/tokens';

export interface TappableProps extends PressableProps {
  ref?: Ref<ViewInstance>;
  feedback?: 'fade' | 'none';
  dimWhenDisabled?: boolean;
}

const PRESSED: ViewStyle = { opacity: interaction.pressedOpacity };
const DISABLED: ViewStyle = { opacity: interaction.disabledOpacity };

export function Tappable({
  style,
  feedback = 'fade',
  dimWhenDisabled = false,
  disabled,
  ...rest
}: TappableProps) {
  const resolve = (state: PressableStateCallbackType): StyleProp<ViewStyle> => {
    const base = typeof style === 'function' ? style(state) : style;
    if (disabled && dimWhenDisabled) return [base, DISABLED];
    if (state.pressed && feedback === 'fade' && !disabled) return [base, PRESSED];
    return base;
  };

  return <Pressable disabled={disabled} style={resolve} {...rest} />;
}
