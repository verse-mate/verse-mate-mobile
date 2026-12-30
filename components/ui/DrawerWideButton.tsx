/**
 * DrawerWideButton
 *
 * A full-width grey button with its icon beside the label, for the one action that sits under a
 * row of DrawerActionButtons at the bottom of a drawer (Remove Highlight, Delete Highlight).
 * Same fill, height and label as every other button; `destructive` turns the icon and label red.
 */

import { Pressable, StyleSheet, Text } from 'react-native';
import { Icon, type IconName } from '@/components/ui/Icon';
import { useElevatedTheme } from '@/hooks/use-elevated-theme';
import { controlSpecs, iconSizes, interaction, spacing } from '@/theme/tokens';

export interface DrawerWideButtonProps {
  icon: IconName;
  label: string;
  onPress: () => void;
  /** Deletes or removes something: red icon and label, the same grey button */
  destructive?: boolean;
  /**
   * For a button that closes a page of cards (Log Out and Delete Account on Settings): the cards'
   * own fill, without their hairline, so it is no brighter than the cards above it
   */
  quiet?: boolean;
  /** Defaults to the label */
  accessibilityLabel?: string;
  accessibilityHint?: string;
  testID?: string;
}

export function DrawerWideButton({
  icon,
  label,
  onPress,
  destructive = false,
  quiet = false,
  accessibilityLabel,
  accessibilityHint,
  testID,
}: DrawerWideButtonProps) {
  const { colors } = useElevatedTheme();
  const tint = destructive ? colors.error : colors.textPrimary;

  return (
    <Pressable
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: quiet ? colors.card : colors.control,
          opacity: pressed ? interaction.pressedOpacity : 1,
        },
      ]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      testID={testID}
    >
      <Icon name={icon} size={iconSizes.control} color={tint} />
      <Text style={[styles.label, { color: tint }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    minHeight: controlSpecs.height,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderRadius: controlSpecs.radius,
  },
  label: {
    flexShrink: 1,
    textAlign: 'center',
    fontSize: controlSpecs.labelFontSize,
    fontWeight: controlSpecs.labelFontWeight,
  },
});
