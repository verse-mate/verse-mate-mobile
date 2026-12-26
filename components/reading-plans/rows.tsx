/**
 * Rows for a card or a sheet: one that does something, and one that is picked from a list.
 */

import { StyleSheet, Text, View } from 'react-native';
import { Icon, type IconName } from '@/components/ui/Icon';
import { Tappable } from '@/components/ui/Tappable';
import { controlSpecs, iconSizes, pageSpecs, radii, spacing } from '@/theme/tokens';
import { Chevron, RowCard, text, usePalette } from './ui';

const CHECK = 26;

export function ActionRow({
  icon,
  title,
  hint,
  onPress,
  testID,
}: {
  icon: IconName;
  title: string;
  hint?: string;
  onPress: () => void;
  testID: string;
}) {
  const { colors } = usePalette();
  return (
    <RowCard bare label={hint ? `${title}. ${hint}` : title} onPress={onPress} testID={testID}>
      <Icon name={icon} size={pageSpecs.rowIconSize} color={colors.textSecondary} />
      <View style={styles.words}>
        <Text style={[text.rowTitle, { color: colors.textPrimary }]}>{title}</Text>
        {hint ? <Text style={[text.label, { color: colors.textSecondary }]}>{hint}</Text> : null}
      </View>
      <Chevron />
    </RowCard>
  );
}

/** One choice of a radio group */
export function PickRow({
  title,
  picked,
  onPress,
  testID,
}: {
  title: string;
  picked: boolean;
  onPress: () => void;
  testID: string;
}) {
  const { colors } = usePalette();
  return (
    <Tappable
      accessibilityRole="radio"
      aria-checked={picked}
      accessibilityLabel={title}
      onPress={onPress}
      style={styles.pick}
      testID={testID}
    >
      <View style={styles.words}>
        <Text style={[text.rowTitle, { color: colors.textPrimary }]}>{title}</Text>
      </View>
      <View
        style={[
          styles.check,
          picked
            ? { backgroundColor: colors.gold, borderColor: colors.gold }
            : { borderColor: colors.textTertiary },
        ]}
      >
        {picked ? <Icon name="checkmark" size={iconSizes.small} color={colors.onGold} /> : null}
      </View>
    </Tappable>
  );
}

const styles = StyleSheet.create({
  words: { flex: 1, paddingVertical: spacing.sm },
  pick: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: controlSpecs.height,
  },
  check: {
    width: CHECK,
    height: CHECK,
    borderRadius: radii.full,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
