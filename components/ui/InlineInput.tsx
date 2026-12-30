/**
 * InlineInput
 *
 * A text input that sits beside a symbol or icon inside a field: the magnifier in a search field,
 * the "$" in Giving. The rule: its text, typed or placeholder, is centred on the same line as the
 * symbol.
 *
 * Two things make that hold:
 *  - the input fills the field's height with no vertical padding (`inlineInput`), so typed text is
 *    centred in the field;
 *  - the placeholder is drawn here, as ordinary text centred in the same box, not by the native
 *    field. iOS draws a native placeholder about 2 pt low once an input with a taller line height
 *    (the note editor) has been on screen in the same session, so it cannot be relied on to stay
 *    level with the symbol.
 *
 * The native placeholder is kept, see-through, so screen readers and tests still find it.
 * Needs a controlled `value`; without one it falls back to the native placeholder.
 */

import type { Ref } from 'react';
import {
  type ColorValue,
  type StyleProp,
  StyleSheet,
  Text,
  TextInput,
  type TextInputInstance,
  type TextInputProps,
  type TextStyle,
  View,
} from 'react-native';
import { inlineInput } from '@/theme/tokens';

interface InlineInputProps extends Omit<TextInputProps, 'style' | 'placeholderTextColor'> {
  ref?: Ref<TextInputInstance>;
  style?: StyleProp<TextStyle>;
  placeholderTextColor: ColorValue;
}

export function InlineInput({
  style,
  placeholder,
  placeholderTextColor,
  value,
  maxFontSizeMultiplier,
  ...rest
}: InlineInputProps) {
  const controlled = value !== undefined;
  const showPlaceholder = controlled && !!placeholder && value.length === 0;
  const flat = StyleSheet.flatten(style) ?? {};

  return (
    <View style={styles.box}>
      {showPlaceholder ? (
        <View pointerEvents="none" style={styles.placeholderBox}>
          <Text
            accessible={false}
            accessibilityElementsHidden
            importantForAccessibility="no"
            numberOfLines={1}
            maxFontSizeMultiplier={maxFontSizeMultiplier}
            style={{
              fontSize: flat.fontSize,
              fontWeight: flat.fontWeight,
              fontFamily: flat.fontFamily,
              color: placeholderTextColor,
            }}
          >
            {placeholder}
          </Text>
        </View>
      ) : null}
      <TextInput
        value={value}
        placeholder={placeholder}
        maxFontSizeMultiplier={maxFontSizeMultiplier}
        placeholderTextColor={controlled ? 'transparent' : placeholderTextColor}
        style={[inlineInput, style, styles.input]}
        {...rest}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  // Takes the room beside the symbol and the field's full height
  box: {
    flex: 1,
    alignSelf: 'stretch',
  },
  // The input fills the box, so the whole field takes the tap
  input: {
    paddingHorizontal: 0,
  },
  placeholderBox: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    justifyContent: 'center',
  },
});
