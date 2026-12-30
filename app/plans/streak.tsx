import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { StreakWeek } from '@/components/reading-plans/streak-week';
import {
  LoadError,
  Loading,
  PageStatusBar,
  SecondaryButton,
  Sheet,
  text,
  usePalette,
  WrongDate,
} from '@/components/reading-plans/ui';
import { planLoadFailure, usePlanStreak } from '@/hooks/reading-plans/use-plan-progress';
import type { Streak } from '@/lib/reading-plans/types';
import { drawerSpecs, fontSizes, fontWeights } from '@/theme/tokens';

const close = () => (router.canGoBack() ? router.back() : router.replace('/plans'));

export default function StreakView() {
  const { t } = useTranslation();
  const streak = usePlanStreak();
  return (
    <>
      <PageStatusBar />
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
  const { t } = useTranslation();
  const { colors } = usePalette();
  return (
    <View style={styles.body} testID="plans-streak-view">
      <View style={styles.numbers}>
        <View style={styles.number}>
          <Text style={[styles.big, { color: colors.textPrimary }]}>{streak.current}</Text>
          <Text style={[text.label, styles.unit, { color: colors.textSecondary }]}>
            {t('reading_plans.streak.daysInARow', { count: streak.current })}
          </Text>
        </View>
        <View style={styles.number}>
          <Text style={[styles.big, { color: colors.textPrimary }]}>{streak.best}</Text>
          <Text style={[text.label, styles.unit, { color: colors.textSecondary }]}>
            {t('reading_plans.streak.best')}
          </Text>
        </View>
      </View>
      <StreakWeek streak={streak} />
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
  // The drawer sets the side margin and the gap under its title
  body: { gap: drawerSpecs.sectionGap },
  numbers: { flexDirection: 'row', alignItems: 'flex-start' },
  number: { flex: 1, alignItems: 'center', gap: 2 },
  unit: { textAlign: 'center' },
  big: {
    fontSize: fontSizes.displayMedium,
    fontWeight: fontWeights.semibold,
    fontVariant: ['tabular-nums'],
  },
});
