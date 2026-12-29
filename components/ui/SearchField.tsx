/**
 * SearchField
 *
 * The app's one search field: a pill as tall as a button, a magnifier, the text, and a round
 * clear button once something is typed. While it is being typed in, its outline turns gold.
 *
 * `surface` says where it sits, which picks the fill: on a page it has the tab track's grey
 * (`searchField`), inside a drawer the control grey, like the tab track there.
 */

import type { ReactNode, Ref } from 'react';
import {
  type StyleProp,
  StyleSheet,
  type TextInputInstance,
  type TextInputProps,
  View,
  type ViewStyle,
} from 'react-native';
import { Icon } from '@/components/ui/Icon';
import { InlineInput } from '@/components/ui/InlineInput';
import { Tappable } from '@/components/ui/Tappable';
import { useTheme } from '@/contexts/ThemeContext';
import { useElevatedTheme } from '@/hooks/use-elevated-theme';
import { useInputFocus } from '@/hooks/use-input-focus';
import { fieldSurfaceOf, iconSizes, interaction, pillSpecs, spacing } from '@/theme/tokens';

const MAX_FONT_SCALE = 2;

export interface SearchFieldProps
  extends Pick<
    TextInputProps,
    | 'placeholder'
    | 'onSubmitEditing'
    | 'blurOnSubmit'
    | 'onFocus'
    | 'onBlur'
    | 'autoFocus'
    | 'accessibilityLabel'
    | 'testID'
  > {
  inputRef?: Ref<TextInputInstance>;
  value: string;
  onChangeText: (text: string) => void;
  /** Called by the clear button; without it the button empties the field */
  onClear?: () => void;
  /** What a screen reader calls the clear button */
  clearLabel?: string;
  clearTestID?: string;
  surface?: 'page' | 'drawer';
  style?: StyleProp<ViewStyle>;
  /** Extra content inside the pill, after the text (rare) */
  trailing?: ReactNode;
}

export function SearchField({
  inputRef,
  value,
  onChangeText,
  onClear,
  clearLabel = 'Clear search',
  clearTestID,
  surface = 'page',
  style,
  trailing,
  placeholder,
  accessibilityLabel,
  onFocus,
  onBlur,
  ...input
}: SearchFieldProps) {
  const page = useTheme();
  const lifted = useElevatedTheme();
  // In a drawer the pill is a control on the drawer's surface; on a page it is the page's field
  const colors = surface === 'drawer' ? lifted.colors : page.colors;
  const focus = useInputFocus({ onFocus, onBlur });
  const hasText = value.length > 0;
  // Light: white with a stroke, like every field. Dark: the fill of the surface it sits on
  const fieldSurface = fieldSurfaceOf(
    colors,
    surface === 'drawer' ? colors.control : colors.searchField
  );

  return (
    <View
      style={[styles.field, fieldSurface, !hasText && styles.fieldEmpty, focus.focusStyle, style]}
    >
      <Icon name="search" size={iconSizes.control} color={colors.textTertiary} />
      <InlineInput
        ref={inputRef}
        maxFontSizeMultiplier={MAX_FONT_SCALE}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textTertiary}
        accessibilityLabel={accessibilityLabel ?? placeholder}
        returnKeyType="search"
        autoCorrect={false}
        autoCapitalize="none"
        style={[styles.input, { color: colors.textPrimary }]}
        {...input}
        {...focus.inputProps}
      />
      {trailing}
      {hasText ? (
        <Tappable
          accessibilityRole="button"
          accessibilityLabel={clearLabel}
          onPress={onClear ?? (() => onChangeText(''))}
          style={styles.clear}
          testID={clearTestID}
        >
          <Icon
            name="close-circle"
            size={iconSizes.control}
            color={colors.textTertiary}
            knockout={fieldSurface.backgroundColor}
          />
        </Tappable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    height: pillSpecs.search.height,
    borderRadius: pillSpecs.radius,
    paddingLeft: pillSpecs.search.paddingHorizontal,
    // Always there, see-through, so the gold outline of a focused field does not move the text
    borderWidth: 1,
    borderColor: 'transparent',
  },
  // With nothing typed there is no clear button, so the field needs its own right margin
  fieldEmpty: { paddingRight: pillSpecs.search.paddingHorizontal },
  input: { fontSize: pillSpecs.search.fontSize, outlineStyle: 'solid', outlineWidth: 0 },
  // A full-size tap box, flush with the pill's right end
  clear: {
    width: interaction.minTapSize,
    height: interaction.minTapSize,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
