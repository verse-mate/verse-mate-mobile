/**
 * DrawerActionButton
 *
 * A grey button with its icon stacked above the label, used in rows of quick
 * actions at the bottom of a drawer (Copy, Share, Save, Color, Note, Delete). Put several
 * in a row with `controlSpecs.gap` between them; each takes an equal share.
 */

import { Pressable, StyleSheet, Text } from 'react-native';
import { Icon, type IconName } from '@/components/ui/Icon';
import { useElevatedTheme } from '@/hooks/use-elevated-theme';
import { controlSpecs, iconSizes, interaction, spacing } from '@/theme/tokens';

export interface DrawerActionButtonProps {
  icon: IconName;
  label: string;
  onPress: () => void;
  /** Greyed out and not tappable */
  disabled?: boolean;
  /** Deletes or removes something: red icon and label, the same grey button */
  destructive?: boolean;
  /** Defaults to the label */
  accessibilityLabel?: string;
  accessibilityHint?: string;
  testID?: string;
}

export function DrawerActionButton({
  icon,
  label,
  onPress,
  disabled = false,
  destructive = false,
  accessibilityLabel,
  accessibilityHint,
  testID,
}: DrawerActionButtonProps) {
  const { colors } = useElevatedTheme();
  const tint = destructive ? colors.error : colors.textPrimary;

  return (
    <Pressable
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: colors.control,
          opacity: disabled
            ? interaction.disabledOpacity
            : pressed
              ? interaction.pressedOpacity
              : 1,
        },
      ]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      testID={testID}
    >
      <Icon name={icon} size={iconSizes.control} color={tint} />
      {/* Shrinks to fit rather than cutting off: five buttons share the row, and on the closed iPhone
          Duo "Memorize" came out as "Memor…" (Alexandr, 2026-12-29) */}
      <Text
        style={[styles.label, { color: tint }]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.7}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    minHeight: controlSpecs.stackedHeight,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    borderRadius: controlSpecs.radius,
  },
  label: {
    fontSize: controlSpecs.labelFontSize,
    fontWeight: controlSpecs.labelFontWeight,
    textAlign: 'center',
  },
});
