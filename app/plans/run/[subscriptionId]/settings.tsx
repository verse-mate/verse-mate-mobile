import { router, useLocalSearchParams } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { formatPlanDate } from '@/components/reading-plans/format';
import { ReminderCard } from '@/components/reading-plans/reminder-card';
import {
  Card,
  DangerButton,
  Header,
  LoadError,
  Loading,
  Page,
  PlanProgress,
  RowCard,
  Section,
  StatusChip,
  text,
  usePalette,
  WrongDate,
} from '@/components/reading-plans/ui';
import { ConfirmationModal } from '@/components/ui/ConfirmationModal';
import { Toast } from '@/components/ui/Toast';
import {
  planActionFailureMessage,
  planLoadFailure,
  useLeaveGoneRun,
  usePlanRun,
  useStopPlan,
} from '@/hooks/reading-plans/use-plan-progress';
import { trackReadingPlanStopped } from '@/lib/analytics/reading-plan-events';
import { spacing } from '@/theme/tokens';

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/plans'));

const FULL_DATE: Intl.DateTimeFormatOptions = {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
};

export default function PlanSettingsScreen() {
  const { t, i18n } = useTranslation();
  const { colors } = usePalette();
  const params = useLocalSearchParams<{ subscriptionId: string; stop?: string }>();
  const subscriptionId = params.subscriptionId ?? '';
  const runQuery = usePlanRun(subscriptionId);
  const run = runQuery.data;
  const stopPlan = useStopPlan();
  const [confirming, setConfirming] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const hideFailure = useCallback(() => setFailure(null), []);
  const gone = useLeaveGoneRun(subscriptionId, runQuery.error);

  useEffect(() => {
    if (params.stop !== '1') return;
    setConfirming(true);
    router.setParams({ stop: undefined });
  }, [params.stop]);

  const stop = () => {
    if (!run) return;
    setConfirming(false);
    setFailure(null);
    stopPlan.mutate(subscriptionId, {
      onSuccess: () => {
        trackReadingPlanStopped({ slug: run.slug, day: run.dayDue });
        router.dismissTo('/plans');
      },
      onError: (error) => setFailure(t(planActionFailureMessage('stop', error))),
    });
  };

  let body: ReactNode = <Loading />;
  if (gone) {
    body = <Loading />;
  } else if (runQuery.isError && !run) {
    body =
      planLoadFailure(runQuery.error) === 'wrong-date' ? (
        <WrongDate />
      ) : (
        <LoadError
          what={t('reading_plans.errors.whatThisPlan')}
          onRetry={() => runQuery.refetch()}
        />
      );
  } else if (run) {
    body = (
      <Page>
        <Section title={t('reading_plans.settings.planSection')}>
          <Card>
            <Row label={t('reading_plans.settings.plan')} value={run.title} />
            <Row
              label={t('reading_plans.settings.started')}
              value={formatPlanDate(run.startDate, i18n.language, FULL_DATE)}
            />
            <Row
              label={t('reading_plans.settings.ends')}
              value={formatPlanDate(run.endDate, i18n.language, FULL_DATE)}
              last
            />
          </Card>
        </Section>
        <Section title={t('reading_plans.settings.progressSection')}>
          <Card style={styles.progress}>
            <Text style={[text.titleSm, { color: colors.textPrimary }]}>
              {t('reading_plans.settings.progressHeading', {
                day: run.dayDue,
                total: run.durationDays,
                percent: run.progressPercent,
              })}
            </Text>
            <PlanProgress percent={run.progressPercent} />
            <Text style={[text.label, { color: colors.textSecondary }]}>
              {t('reading_plans.settings.daysFinished', {
                done: run.completedDays,
                total: run.durationDays,
              })}
            </Text>
            {run.schedule && run.schedule.kind !== 'behind' ? (
              <StatusChip schedule={run.schedule} />
            ) : null}
          </Card>
        </Section>
        {run.status === 'active' ? (
          <Section title={t('reading_plans.settings.reminderSection')}>
            <ReminderCard run={run} />
          </Section>
        ) : null}
        {run.status === 'active' ? (
          <View style={styles.stop}>
            <DangerButton
              title={t('reading_plans.menu.stop')}
              icon="stop-circle-outline"
              onPress={() => setConfirming(true)}
              disabled={stopPlan.isPending}
              testID="plan-stop"
            />
            <Text style={[text.caption, styles.center, { color: colors.textSecondary }]}>
              {t('reading_plans.settings.stopNote')}
            </Text>
          </View>
        ) : null}
      </Page>
    );
  }

  return (
    <View style={[styles.flex, { backgroundColor: colors.backgroundPage }]}>
      <Header title={t('reading_plans.settings.title')} onBack={goBack} />
      {body}
      <Toast visible={failure !== null} message={failure ?? ''} kind="error" onHide={hideFailure} />
      <ConfirmationModal
        visible={confirming && !!run}
        title={t('reading_plans.stop.title')}
        icon="alert-circle-outline"
        message={t('reading_plans.stop.message', { plan: run?.title ?? '' })}
        buttons={[
          {
            text: t('reading_plans.stop.cancel'),
            style: 'cancel',
            onPress: () => setConfirming(false),
          },
          {
            text: t('reading_plans.stop.confirm'),
            style: 'destructive',
            onPress: stop,
            testID: 'plan-stop-confirm',
          },
        ]}
        onClose={() => setConfirming(false)}
      />
    </View>
  );
}

const LARGE_TEXT = 1.4;

function Row({ label, value, last }: { label: string; value: string; last?: boolean }) {
  const { colors } = usePalette();
  const under = useWindowDimensions().fontScale > LARGE_TEXT;
  return (
    <RowCard last={last}>
      <View style={under ? styles.under : styles.beside}>
        <Text style={[text.body, { color: colors.textSecondary }]}>{label}</Text>
        <Text style={[text.body, !under && styles.value, { color: colors.textPrimary }]}>
          {value}
        </Text>
      </View>
    </RowCard>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  progress: { padding: spacing.lg, gap: spacing.sm },
  beside: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
  },
  under: { flex: 1, flexDirection: 'column', paddingVertical: spacing.md },
  value: { flex: 1, textAlign: 'right' },
  // The page puts a section's gap above it
  stop: { gap: spacing.sm },
});
