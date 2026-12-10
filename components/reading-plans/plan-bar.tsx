import { useTranslation } from 'react-i18next';
import { type LayoutChangeEvent, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fontSizes, fontWeights, spacing } from '@/theme/tokens';
import { text, usePalette } from './ui';

export type PlanBarProps = {
  label: string;
  position: number;
  total: number;
  otherDay?: boolean;
  busy?: boolean;
  onNext: () => void;
  onBack: () => void;
};

export function PlanBar({
  label,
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
          {
            backgroundColor: colors.backgroundElevated,
            borderColor: colors.borderSecondary,
            shadowColor: colors.shadow,
          },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('reading_plans.bar.backToDay')}
          onPress={onBack}
          style={styles.info}
          testID="plan-bar-back"
        >
          <Text
            numberOfLines={1}
            style={[text.body, { color: colors.textPrimary, fontWeight: fontWeights.semibold }]}
          >
            {label}
          </Text>
          <Text style={[text.caption, { color: colors.textSecondary }]}>
            {t(otherDay ? 'reading_plans.bar.positionOtherDay' : 'reading_plans.bar.position', {
              position,
              total,
            })}
          </Text>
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
            { backgroundColor: colors.gold, opacity: pressed || busy ? 0.8 : 1 },
          ]}
          testID="plan-bar-next"
        >
          <Text style={[styles.nextText, { color: colors.onGold }]}>
            {t(last ? 'reading_plans.bar.done' : 'reading_plans.bar.next')}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  dock: { position: 'absolute', left: 0, right: 0, paddingHorizontal: spacing.md },
  inFlow: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderRadius: 12,
    borderWidth: 1,
    paddingLeft: spacing.lg,
    paddingRight: spacing.sm,
    paddingVertical: spacing.sm,
    shadowOpacity: 1,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  info: { flex: 1, minHeight: 44, justifyContent: 'center' },
  next: {
    minHeight: 44,
    minWidth: 88,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  nextText: { fontSize: fontSizes.body, fontWeight: fontWeights.semibold },
});
