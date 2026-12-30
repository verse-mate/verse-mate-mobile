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
 * On the web build a radio, a checkbox, a switch and a tab also answer the space bar, which
 * react-native-web gives to buttons only. Every control also says there whether it is checked,
 * chosen, open or busy: react-native-web leaves `accessibilityState` out of the page.
 *
 * A style function still works: `style={({ pressed }) => …}`; the fade is added on top.
 */

import type { Ref } from 'react';
import {
  type AccessibilityProps,
  type AccessibilityRole,
  type HostInstance,
  type KeyDownEvent,
  Platform,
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

const CHOICES: AccessibilityRole[] = ['radio', 'checkbox', 'switch', 'tab'];

const SAYS_CHOSEN: Partial<Record<AccessibilityRole, string>> = {
  tab: 'aria-selected',
  radio: 'aria-checked',
};

function stateOnThePage({ accessibilityRole, accessibilityState }: AccessibilityProps) {
  if (Platform.OS !== 'web' || !accessibilityState) return null;
  const { checked, selected, expanded, busy } = accessibilityState;
  const chosen = (accessibilityRole && SAYS_CHOSEN[accessibilityRole]) ?? 'aria-pressed';
  return {
    'aria-checked': checked,
    'aria-expanded': expanded,
    'aria-busy': busy,
    ...(selected === undefined ? null : { [chosen]: selected }),
  };
}

export function Tappable({
  style,
  feedback = 'fade',
  dimWhenDisabled = false,
  disabled,
  ...rest
}: TappableProps) {
  const { accessibilityRole, onPress } = rest;
  const answersSpace =
    Platform.OS === 'web' &&
    !disabled &&
    !!accessibilityRole &&
    CHOICES.includes(accessibilityRole);
  const pressWithSpace = (event: KeyDownEvent) => {
    if (event.nativeEvent.key !== ' ' || event.target !== event.currentTarget) return;
    event.preventDefault();
    if ((event.nativeEvent as KeyDownEvent['nativeEvent'] & { repeat?: boolean }).repeat) return;
    onPress?.(event as unknown as Parameters<NonNullable<typeof onPress>>[0]);
  };
  const resolve = (state: PressableStateCallbackType): StyleProp<ViewStyle> => {
    const base = typeof style === 'function' ? style(state) : style;
    if (disabled && dimWhenDisabled) return [base, DISABLED];
    if (state.pressed && feedback === 'fade' && !disabled) return [base, PRESSED];
    return base;
  };

  return (
    <Pressable
      disabled={disabled}
      style={resolve}
      {...(answersSpace ? { onKeyDown: pressWithSpace } : null)}
      {...stateOnThePage(rest)}
      {...rest}
    />
  );
}
