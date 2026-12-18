import { useState } from 'react';
import type { TextInputProps } from 'react-native';
import { useTheme } from '@/contexts/ThemeContext';

/**
 * The focused look of anything you type into, in one place.
 *
 * A field shows it is being typed in by turning its outline gold (`colors.focus`); the cursor and
 * the selection handles are the same gold. Spread `inputProps` on the `TextInput` and add
 * `focusStyle` to whatever draws the field's outline:
 *
 *   const focus = useInputFocus();
 *   <TextInput {...focus.inputProps} style={[styles.input, focus.focusStyle]} />
 *
 * The field must already have a 1 pt border (a see-through one will do), so the outline does not
 * move the text when it appears.
 */
export function useInputFocus(handlers?: Pick<TextInputProps, 'onFocus' | 'onBlur'>) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);

  const inputProps: Pick<
    TextInputProps,
    'onFocus' | 'onBlur' | 'selectionColor' | 'cursorColor' | 'selectionHandleColor'
  > = {
    onFocus: (event) => {
      setFocused(true);
      handlers?.onFocus?.(event);
    },
    onBlur: (event) => {
      setFocused(false);
      handlers?.onBlur?.(event);
    },
    selectionColor: colors.focus,
    cursorColor: colors.focus,
    selectionHandleColor: colors.focus,
  };

  return {
    focused,
    inputProps,
    focusStyle: focused ? { borderColor: colors.focus } : null,
  };
}
