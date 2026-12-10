import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { formatPlanDate } from '@/components/reading-plans/format';
import {
  LightStatusBar,
  LoadError,
  Loading,
  SecondaryButton,
  Sheet,
  text,
  usePalette,
  WrongDate,
} from '@/components/reading-plans/ui';
import { planLoadFailure, usePlanStreak } from '@/hooks/reading-plans/use-plan-progress';
import type { Streak } from '@/lib/reading-plans/types';
import { fontSizes, fontWeights, spacing } from '@/theme/tokens';

const close = () => (router.canGoBack() ? router.back() : router.replace('/plans'));

export default function StreakView() {
  const { t } = useTranslation();
  const streak = usePlanStreak();
  return (
    <>
      <LightStatusBar />
      <Sheet title={t('reading_plans.streak.title')} onClose={close}>
        {streak.isPending ? <Loading /> : null}
        {streak.isError && !streak.data ? (
          planLoadFailure(streak.error) === 'wrong-date' ? (
            <WrongDate />
          ) : (
            <LoadError
              what={t('reading_plans.errors.whatYourStreak')}
              onRetry={() => streak.refetch()}
            />
          )
        ) : null}
        {streak.data ? <StreakBody streak={streak.data} /> : null}
      </Sheet>
    </>
  );
}

function StreakBody({ streak }: { streak: Streak }) {
  const { t, i18n } = useTranslation();
  const { colors } = usePalette();
  return (
    <View style={styles.body} testID="plans-streak-view">
      <View style={styles.numbers}>
        <View style={styles.number}>
          <Text style={[styles.big, { color: colors.textPrimary }]}>{streak.current}</Text>
          <Text style={[text.label, { color: colors.textSecondary }]}>
            {t('reading_plans.streak.daysInARow', { count: streak.current })}
          </Text>
        </View>
        <View style={[styles.divider, { backgroundColor: colors.borderSecondary }]} />
        <View style={styles.number}>
          <Text style={[styles.big, { color: colors.textPrimary }]}>{streak.best}</Text>
          <Text style={[text.label, { color: colors.textSecondary }]}>
            {t('reading_plans.streak.best')}
          </Text>
        </View>
      </View>
      <View accessibilityRole="list" style={styles.week}>
        {streak.lastSeven.map((d) => {
          const today = d.date === streak.today;
          const date = formatPlanDate(d.date, i18n.language, {
            weekday: 'long',
            month: 'short',
            day: 'numeric',
          });
          const label = d.read
            ? t('reading_plans.streak.dayRead', { date })
            : today
              ? t('reading_plans.streak.dayNotReadYet', { date })
              : t('reading_plans.streak.dayNotRead', { date });
          return (
            <View key={d.date} accessible accessibilityLabel={label} style={styles.dayCol}>
              <View
                style={[
                  styles.dot,
                  d.read
                    ? { backgroundColor: colors.textPrimary, borderColor: colors.textPrimary }
                    : {
                        borderColor: today ? colors.textSecondary : colors.borderSecondary,
                        borderStyle: today ? 'dashed' : 'solid',
                      },
                ]}
              >
                {d.read ? <Ionicons name="checkmark" size={16} color={colors.background} /> : null}
              </View>
              <Text
                style={[
                  text.caption,
                  {
                    color: today ? colors.textPrimary : colors.textSecondary,
                    fontWeight: today ? fontWeights.semibold : fontWeights.regular,
                    textDecorationLine: today ? 'underline' : 'none',
                  },
                ]}
              >
                {today
                  ? t('reading_plans.streak.today')
                  : formatPlanDate(d.date, i18n.language, { weekday: 'narrow' })}
              </Text>
            </View>
          );
        })}
      </View>
      <Text style={[text.label, { color: colors.textSecondary }]}>
        {streak.current === 0
          ? t('reading_plans.streak.emptyHint')
          : t('reading_plans.streak.hint')}
      </Text>
      <SecondaryButton
        title={t('reading_plans.streak.seeBadges')}
        onPress={() => router.replace('/plans/badges')}
        testID="plans-streak-badges"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.lg, gap: spacing.xl, paddingTop: spacing.sm },
  numbers: { flexDirection: 'row', alignItems: 'center' },
  number: { flex: 1, alignItems: 'center', gap: 2 },
  big: {
    fontSize: fontSizes.displayMedium,
    fontWeight: fontWeights.bold,
    fontVariant: ['tabular-nums'],
  },
  divider: { width: StyleSheet.hairlineWidth, alignSelf: 'stretch' },
  week: { flexDirection: 'row', justifyContent: 'space-between' },
  dayCol: { alignItems: 'center', gap: 6, minWidth: 40 },
  dot: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
