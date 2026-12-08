import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import {
  Header,
  LoadError,
  Loading,
  text,
  usePalette,
  WrongDate,
} from '@/components/reading-plans/ui';
import { planLoadFailure, usePlanRun } from '@/hooks/reading-plans/use-plan-progress';
import { spacing } from '@/theme/tokens';

export default function PlanRunScreen() {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const { subscriptionId = '' } = useLocalSearchParams<{ subscriptionId: string }>();
  const run = usePlanRun(subscriptionId);
  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/plans'));
  let body = <Loading />;
  if (run.isError) {
    body =
      planLoadFailure(run.error) === 'wrong-date' ? (
        <WrongDate />
      ) : (
        <LoadError what={t('reading_plans.errors.whatYourPlans')} onRetry={() => run.refetch()} />
      );
  } else if (run.data) {
    const day = run.data.days.find((d) => d.dayNumber === run.data.dayDue);
    body = (
      <View style={styles.body}>
        <Text style={[text.title, { color: colors.textPrimary }]}>{run.data.title}</Text>
        <Text style={[text.body, { color: colors.textSecondary }]}>
          {t('reading_plans.common.dayOf', { day: run.data.dayDue, total: run.data.durationDays })}
        </Text>
        {day ? <Text style={[text.body, { color: colors.textPrimary }]}>{day.title}</Text> : null}
      </View>
    );
  }
  return (
    <View style={[styles.flex, { backgroundColor: colors.backgroundSecondary }]}>
      <Header title={run.data?.title ?? ''} onBack={goBack} />
      {body}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  body: { padding: spacing.lg, gap: spacing.sm },
});
