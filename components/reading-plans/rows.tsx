/**
 * Rows for a card or a sheet: one that does something, one that is picked from a list, and one
 * that is turned on and off. A row lies straight in a sheet unless it is `inCard`, where a line
 * parts it from the next one.
 */

import { StyleSheet, Text, View } from 'react-native';
import { Icon, type IconName } from '@/components/ui/Icon';
import { Switch } from '@/components/ui/Switch';
import { Tappable } from '@/components/ui/Tappable';
import { controlSpecs, iconSizes, pageSpecs, radii, spacing } from '@/theme/tokens';
import { Chevron, RowCard, text, usePalette } from './ui';

const CHECK = 26;

type Place = { inCard?: boolean; last?: boolean };

export function ActionRow({
  icon,
  title,
  hint,
  inCard = false,
  last,
  onPress,
  testID,
}: Place & {
  icon: IconName;
  title: string;
  hint?: string;
  onPress: () => void;
  testID: string;
}) {
  const { colors } = usePalette();
  return (
    <RowCard
      bare={!inCard}
      last={last}
      label={hint ? `${title}. ${hint}` : title}
      onPress={onPress}
      testID={testID}
    >
      <Icon name={icon} size={pageSpecs.rowIconSize} color={colors.textSecondary} />
      <RowWords title={title} detail={hint} />
      <Chevron />
    </RowCard>
  );
}

/** One choice of a radio group, or a checkbox when it stands on its own */
export function PickRow({
  title,
  detail,
  picked,
  many = false,
  inCard = false,
  last = false,
  onPress,
  testID,
}: Place & {
  title: string;
  detail?: string;
  picked: boolean;
  many?: boolean;
  onPress: () => void;
  testID: string;
}) {
  const { colors } = usePalette();
  return (
    <Tappable
      accessibilityRole={many ? 'checkbox' : 'radio'}
      aria-checked={picked}
      accessibilityLabel={detail ? `${title}, ${detail}` : title}
      onPress={onPress}
      style={[
        styles.pick,
        inCard && styles.inCard,
        inCard && !last && { ...styles.parted, borderBottomColor: colors.border },
      ]}
      testID={testID}
    >
      <RowWords title={title} detail={detail} />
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

/** The whole row is the switch: the one drawn at its end only shows the state */
export function SwitchRow({
  title,
  hint,
  on,
  busy,
  last = true,
  onPress,
  testID,
}: Pick<Place, 'last'> & {
  title: string;
  hint: string;
  on: boolean;
  busy: boolean;
  onPress: () => void;
  testID: string;
}) {
  const { colors } = usePalette();
  return (
    <Tappable
      accessibilityRole="switch"
      accessibilityLabel={title}
      accessibilityHint={hint}
      aria-checked={on}
      aria-busy={busy}
      onPress={onPress}
      testID={testID}
      style={[styles.switch, !last && { ...styles.parted, borderBottomColor: colors.border }]}
    >
      <View style={styles.switchWords}>
        <Text style={[text.body, { color: colors.textPrimary }]}>{title}</Text>
        <Text style={[text.label, { color: colors.textSecondary }]}>{hint}</Text>
      </View>
      <View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Switch value={on} />
      </View>
    </Tappable>
  );
}

/** A row's title with a quieter line under it */
export function RowWords({ title, detail }: { title: string; detail?: string }) {
  const { colors } = usePalette();
  return (
    <View style={styles.words}>
      <Text style={[text.rowTitle, { color: colors.textPrimary }]}>{title}</Text>
      {detail ? <Text style={[text.label, { color: colors.textSecondary }]}>{detail}</Text> : null}
    </View>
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
  switch: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 64,
    paddingHorizontal: pageSpecs.boxPadding,
    paddingVertical: spacing.md,
  },
  switchWords: { flex: 1, paddingVertical: spacing.md, gap: 2 },
  inCard: { paddingHorizontal: pageSpecs.boxPadding },
  parted: { borderBottomWidth: StyleSheet.hairlineWidth },
  check: {
    width: CHECK,
    height: CHECK,
    borderRadius: radii.full,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
