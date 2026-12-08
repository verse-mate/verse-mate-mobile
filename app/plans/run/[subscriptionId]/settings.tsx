import { router, useLocalSearchParams } from 'expo-router';
import { type ReactNode, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { formatPlanDate } from '@/components/reading-plans/format';
import {
  Card,
  DangerButton,
  FailureLine,
  Header,
  LoadError,
  Loading,
  Page,
  PlanProgress,
  RowCard,
  StatusChip,
  text,
  usePalette,
  WrongDate,
} from '@/components/reading-plans/ui';
import { ConfirmationModal } from '@/components/ui/ConfirmationModal';
import {
  planActionFailureMessage,
  planLoadFailure,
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
  if (runQuery.isError) {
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
        <Section title={t('reading_plans.settings.reminderSection')}>
          <ReminderRow />
        </Section>
        {run.status === 'active' ? (
          <View style={styles.stop}>
            {failure ? <FailureLine message={failure} /> : null}
            <DangerButton
              title={t('reading_plans.menu.stop')}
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
    <View style={[styles.flex, { backgroundColor: colors.backgroundSecondary }]}>
      <Header title={t('reading_plans.settings.title')} onBack={goBack} />
      {body}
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
          { text: t('reading_plans.stop.confirm'), style: 'destructive', onPress: stop },
        ]}
        onClose={() => setConfirming(false)}
      />
    </View>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const { colors } = usePalette();
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={[text.section, { color: colors.textSecondary }]}>
        {title}
      </Text>
      {children}
    </View>
  );
}

function Row({ label, value, last }: { label: string; value: string; last?: boolean }) {
  const { colors } = usePalette();
  return (
    <RowCard last={last}>
      <Text style={[text.body, { color: colors.textSecondary }]}>{label}</Text>
      <Text numberOfLines={2} style={[text.body, styles.value, { color: colors.textPrimary }]}>
        {value}
      </Text>
    </RowCard>
  );
}

function ReminderRow() {
  const { t } = useTranslation();
  const { colors } = usePalette();
  return (
    <Card>
      <View
        accessible
        accessibilityRole="switch"
        accessibilityLabel={t('reading_plans.reminder.dailyReminder')}
        accessibilityState={{ checked: false, disabled: true }}
        style={styles.switchRow}
        testID="plan-reminder-row"
      >
        <View style={[styles.flex, styles.switchText]}>
          <Text style={[text.body, { color: colors.textPrimary }]}>
            {t('reading_plans.reminder.dailyReminder')}
          </Text>
          <Text style={[text.caption, { color: colors.textSecondary }]}>
            {t('reading_plans.reminder.dailyReminderHint')}
          </Text>
        </View>
        <View style={[styles.track, { backgroundColor: colors.borderStrong }]}>
          <View style={[styles.thumb, { backgroundColor: colors.white }]} />
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  section: { gap: spacing.sm },
  progress: { padding: spacing.lg, gap: spacing.sm },
  value: { flex: 1, textAlign: 'right', paddingVertical: spacing.md },
  switchText: { paddingVertical: spacing.md, gap: 2 },
  stop: { gap: spacing.sm, marginTop: spacing.sm },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 64,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  track: { width: 51, height: 31, borderRadius: 16, padding: 2, justifyContent: 'center' },
  thumb: { width: 27, height: 27, borderRadius: 14, alignSelf: 'flex-start' },
});
