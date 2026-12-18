import { useTranslation } from 'react-i18next';
import { type LayoutChangeEvent, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '@/components/ui/Icon';
import {
  fontWeights,
  iconSizes,
  interaction,
  pageSpecs,
  pillSpecs,
  radii,
  shadowsOf,
  spacing,
} from '@/theme/tokens';
import { PLAN_BAR_CIRCLE, PlanCover, text, usePalette } from './ui';

export type PlanBarProps = {
  label: string;
  /** The plan's slug, for its cover picture; absent until the plan has loaded */
  slug?: string;
  position: number;
  total: number;
  otherDay?: boolean;
  busy?: boolean;
  onNext: () => void;
  onBack: () => void;
};

/**
 * The bar under a chapter that is being read as part of a plan: a pill, like the app's tab
 * track, with a circle at each end.
 *
 * - The left part shows the plan's cover in a circle and what is being read. Tapping it goes
 *   back to the plan's day.
 * - The gold circle marks this reading as read and opens the next one (an arrow pointing right),
 *   or ends the day on the last reading (a tick).
 *
 * The circles sit the tab track's own 4 from the pill's edge, so the pill's round ends run
 * parallel to them, and the bar is no taller than it needs to be.
 */
export function PlanBar({
  label,
  slug,
  position,
  total,
  otherDay,
  busy,
  onNext,
  onBack,
  docked,
  onLayout,
}: PlanBarProps & { docked?: boolean; onLayout?: (event: LayoutChangeEvent) => void }) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const insets = useSafeAreaInsets();
  const last = position === total;
  return (
    <View
      role="region"
      aria-label={t(otherDay ? 'reading_plans.bar.regionOtherDay' : 'reading_plans.bar.region')}
      pointerEvents="box-none"
      onLayout={onLayout}
      style={
        docked
          ? [styles.dock, { bottom: insets.bottom + spacing.md }]
          : [
              styles.inFlow,
              {
                backgroundColor: colors.background,
                borderTopColor: colors.borderSecondary,
                paddingBottom: insets.bottom + spacing.sm,
              },
            ]
      }
      testID="plan-bar"
    >
      <View
        style={[
          styles.bar,
          shadowsOf(colors).floating,
          {
            backgroundColor: colors.backgroundElevated,
            borderColor: colors.borderSecondary,
          },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('reading_plans.bar.backToDay')}
          onPress={onBack}
          style={({ pressed }) => [
            styles.info,
            !slug && styles.infoBare,
            { opacity: pressed ? interaction.pressedOpacity : 1 },
          ]}
          testID="plan-bar-back"
        >
          {slug ? <PlanCover slug={slug} title={label} size="mini" /> : null}
          <View style={styles.words}>
            <Text
              numberOfLines={1}
              style={[text.body, { color: colors.textPrimary, fontWeight: fontWeights.semibold }]}
            >
              {label}
            </Text>
            <Text numberOfLines={1} style={[text.caption, { color: colors.textSecondary }]}>
              {t(otherDay ? 'reading_plans.bar.positionOtherDay' : 'reading_plans.bar.position', {
                position,
                total,
              })}
            </Text>
          </View>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t(
            last ? 'reading_plans.bar.doneLabel' : 'reading_plans.bar.nextLabel',
            {
              segment: label,
            }
          )}
          accessibilityState={{ busy: !!busy, disabled: !!busy }}
          disabled={busy}
          onPress={onNext}
          style={({ pressed }) => [
            styles.next,
            {
              backgroundColor: colors.gold,
              opacity: pressed || busy ? interaction.pressedOpacity : 1,
            },
          ]}
          testID="plan-bar-next"
        >
          <Icon
            name={last ? 'checkmark' : 'arrow-forward'}
            size={iconSizes.header}
            color={colors.onGold}
          />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // The bar sits on the page margin
  dock: { position: 'absolute', left: 0, right: 0, paddingHorizontal: pageSpecs.sidePadding },
  inFlow: {
    paddingHorizontal: pageSpecs.sidePadding,
    paddingTop: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderRadius: radii.full,
    borderWidth: 1,
    // The same inset as a tab inside the tab track, on every side
    padding: pillSpecs.switcher.inset,
  },
  info: {
    flex: 1,
    minHeight: PLAN_BAR_CIRCLE,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  // Before the plan has loaded there is no cover, so the words keep clear of the round end
  infoBare: { paddingLeft: spacing.lg },
  words: { flex: 1 },
  next: {
    width: PLAN_BAR_CIRCLE,
    height: PLAN_BAR_CIRCLE,
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
