import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { useAuth } from '@/contexts/AuthContext';
import { fontWeights, spacing } from '@/theme/tokens';
import { go, type Me, type PlanDetail, useApi } from '../api';
import { formatDate } from '../copy';
import {
  Card,
  Chevron,
  Header,
  LoadError,
  Loading,
  Page,
  PlanCover,
  PlanProgress,
  PrimaryButton,
  RowCard,
  SecondaryButton,
  Sheet,
  text,
  usePalette,
} from '../ui';

type Props = { completedRun?: boolean; sample?: number; toast?: string };

const PREVIEW_DAYS = 10;

export function PlanPage({ completedRun, sample, toast }: Props) {
  const { colors } = usePalette();
  const { isAuthenticated } = useAuth();
  const planQuery = useApi<PlanDetail>('/reading-plans/plans/plan');
  const me = useApi<Me>(isAuthenticated ? '/reading-plans/me' : null);
  const plan = planQuery.data;
  if (planQuery.isPending || (isAuthenticated && me.isPending)) {
    return (
      <View style={[styles.flex, { backgroundColor: colors.backgroundSecondary }]}>
        <Header title="" back />
        <Loading />
      </View>
    );
  }
  if (!plan) {
    return (
      <View style={[styles.flex, { backgroundColor: colors.backgroundSecondary }]}>
        <Header title="Reading Plans" back />
        <LoadError what="this plan" onRetry={() => planQuery.refetch()} />
      </View>
    );
  }
  const running = me.data?.active.find((r) => r.slug === plan.slug);
  const finished = me.data?.completed.find((r) => r.slug === plan.slug);
  const start = () =>
    isAuthenticated ? go('day/started-badge') : router.push('/noticket-54/auth/login-from-plan');
  const footer = completedRun ? (
    running ? (
      <PrimaryButton
        title={`Go to your current run (Day ${running.day_due})`}
        onPress={() => go('day/on-track')}
      />
    ) : (
      <PrimaryButton title="Start Plan Again" onPress={start} />
    )
  ) : running ? (
    <PrimaryButton title="Go to Today" onPress={() => go('day/on-track')} />
  ) : (
    <PrimaryButton title="Start Plan" onPress={start} />
  );
  return (
    <View style={[styles.flex, { backgroundColor: colors.backgroundSecondary }]}>
      <Header title="" back />
      <Page
        footer={
          toast ? (
            <View style={styles.footerStack}>
              <View
                accessibilityRole="alert"
                style={[
                  styles.failure,
                  { backgroundColor: colors.backgroundElevated, borderColor: colors.error },
                ]}
              >
                <Ionicons name="alert-circle" size={20} color={colors.error} />
                <Text style={[text.label, styles.flex, { color: colors.textPrimary }]}>
                  {toast}
                </Text>
              </View>
              {footer}
            </View>
          ) : (
            footer
          )
        }
      >
        <PlanCover title={plan.title} style={plan.cover_style} size="hero" />
        <View style={styles.intro}>
          <Text accessibilityRole="header" style={[text.title, { color: colors.textPrimary }]}>
            {plan.title}
          </Text>
          <Text style={[text.label, { color: colors.textSecondary }]}>{plan.duration} days</Text>
        </View>
        {completedRun && finished ? (
          <Card style={styles.statusCard}>
            <View style={styles.statusLine}>
              <Ionicons name="checkmark-circle" size={20} color={colors.textPrimary} />
              <Text style={[text.titleSm, { color: colors.textPrimary }]}>
                Finished{' '}
                {formatDate(finished.completed_on ?? '', {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                })}
              </Text>
            </View>
            <Text style={[text.label, { color: colors.textSecondary }]}>
              {running
                ? `This is an earlier run, kept for reference. You're reading this plan again: Day ${running.day_due} of ${running.duration}.`
                : "This run is finished and can't be changed. Starting the plan again begins a new run from Day 1."}
            </Text>
          </Card>
        ) : null}
        {!completedRun && running ? (
          <Card style={styles.statusCard}>
            <Text style={[text.titleSm, { color: colors.textPrimary }]}>
              Day {running.day_due} of {running.duration}
            </Text>
            <PlanProgress
              percent={running.progress_percent}
              label={`${running.progress_percent}% complete`}
            />
            <Text style={[text.label, { color: colors.textSecondary }]}>
              You’re reading this plan. {running.progress_percent}% done.
            </Text>
          </Card>
        ) : null}
        <Text style={[text.body, { color: colors.textPrimary }]}>{plan.description}</Text>
        {plan.credit ? (
          <Text style={[text.label, { color: colors.textSecondary }]}>{plan.credit}</Text>
        ) : null}
        <View style={styles.daysHead}>
          <Text accessibilityRole="header" style={[text.titleSm, { color: colors.textPrimary }]}>
            Days
          </Text>
          <Text style={[text.label, { color: colors.textSecondary }]}>
            Tap a day to see its readings
          </Text>
        </View>
        <Card>
          {plan.days.slice(0, PREVIEW_DAYS).map((d, i, shown) => (
            <RowCard
              key={d.number}
              last={i === shown.length - 1 && plan.days.length <= PREVIEW_DAYS}
              label={`Day ${d.number}, ${d.title}`}
              onPress={() => go('plan/sample')}
            >
              <Text style={[text.label, styles.dayNumber, { color: colors.textSecondary }]}>
                Day {d.number}
              </Text>
              <Text
                style={[text.body, styles.flex, styles.dayTitle, { color: colors.textPrimary }]}
              >
                {d.title}
              </Text>
              <Chevron />
            </RowCard>
          ))}
          {plan.days.length > PREVIEW_DAYS ? (
            <RowCard last label={`Show all ${plan.days.length} days`} onPress={() => undefined}>
              <Text
                style={[
                  text.body,
                  styles.flex,
                  { color: colors.textPrimary, fontWeight: fontWeights.medium },
                ]}
              >
                Show all {plan.days.length} days
              </Text>
              <Ionicons name="chevron-down" size={18} color={colors.textTertiary} />
            </RowCard>
          ) : null}
        </Card>
      </Page>
      {sample ? <SampleSheet plan={plan} dayNumber={sample} onStart={start} /> : null}
    </View>
  );
}

function SampleSheet({
  plan,
  dayNumber,
  onStart,
}: {
  plan: PlanDetail;
  dayNumber: number;
  onStart: () => void;
}) {
  const { colors } = usePalette();
  const day = plan.days[dayNumber - 1];
  return (
    <Sheet title={`Day ${day.number} of ${plan.duration}`} onClose={() => router.back()}>
      <View style={styles.sampleBody}>
        <Text style={[text.titleSm, { color: colors.textPrimary }]}>{day.title}</Text>
        <Text style={[text.label, { color: colors.textSecondary }]}>
          A sample of this day. Looking at it doesn’t start the plan.
        </Text>
      </View>
      {day.segments.map((s, i) => (
        <RowCard key={s.position} last={i === day.segments.length - 1} label={s.label}>
          <Ionicons
            name={s.kind === 'devotional' ? 'document-text-outline' : 'book-outline'}
            size={20}
            color={colors.textSecondary}
          />
          <Text style={[text.body, styles.flex, { color: colors.textPrimary }]}>{s.label}</Text>
        </RowCard>
      ))}
      <View style={styles.sampleActions}>
        <PrimaryButton title="Start Plan" onPress={onStart} />
        <SecondaryButton title="Close" onPress={() => router.back()} />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  intro: { gap: spacing.xs },
  statusCard: { padding: spacing.lg, gap: spacing.sm },
  statusLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  daysHead: { gap: 2, marginTop: spacing.sm },
  dayNumber: { width: 64, fontVariant: ['tabular-nums'] },
  dayTitle: { paddingVertical: spacing.md },
  sampleBody: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm, gap: spacing.xs },
  sampleActions: { paddingHorizontal: spacing.lg, paddingTop: spacing.lg, gap: spacing.md },
  footerStack: { gap: spacing.sm },
  failure: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: 12,
    borderWidth: 1,
  },
});
