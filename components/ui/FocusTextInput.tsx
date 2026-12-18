/**
 * FocusTextInput
 *
 * A plain `TextInput` with the app's focused look built in: while it is being typed in, its
 * outline turns gold, and the cursor and selection handles are gold too (see `useInputFocus`).
 * Use it wherever a screen draws its own text field; forms with a label use `ui/TextInput`, and
 * search uses `SearchField`.
 *
 * When the outline belongs to a box around the input (a field with a "$" or a send button inside),
 * pass `onFocusChange` and colour that box with `colors.focus` yourself.
 */

import type { ComponentProps } from 'react';
import { TextInput } from 'react-native';
import { useInputFocus } from '@/hooks/use-input-focus';

export type FocusTextInputProps = ComponentProps<typeof TextInput> & {
  /** For a field whose outline is drawn by a box around the input */
  onFocusChange?: (focused: boolean) => void;
  /** The field shows an error: its red outline stays, focused or not */
  invalid?: boolean;
};

export function FocusTextInput({
  style,
  onFocus,
  onBlur,
  onFocusChange,
  invalid = false,
  ...rest
}: FocusTextInputProps) {
  const focus = useInputFocus({
    onFocus: (event) => {
      onFocusChange?.(true);
      onFocus?.(event);
    },
    onBlur: (event) => {
      onFocusChange?.(false);
      onBlur?.(event);
    },
  });

  return (
    <TextInput
      {...rest}
      {...focus.inputProps}
      style={[style, onFocusChange || invalid ? null : focus.focusStyle]}
    />
  );
}
