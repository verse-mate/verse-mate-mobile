import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ConfirmationModal } from '@/components/ui/ConfirmationModal';
import { spacing } from '@/theme/tokens';
import { go, type RunDetail, useApi } from '../api';
import { formatDate } from '../copy';
import {
  Card,
  Chevron,
  DangerButton,
  FailureLine,
  Header,
  LoadError,
  Loading,
  Page,
  PlanProgress,
  RowCard,
  SecondaryButton,
  StatusChip,
  text,
  usePalette,
} from '../ui';

export type Reminder = 'off' | 'on' | 'refused' | 'limit' | 'web';

type Props = { reminder?: Reminder; stopConfirm?: boolean; toast?: string };

export function PlanSettings({ reminder = 'off', stopConfirm, toast }: Props) {
  const { colors } = usePalette();
  const runQuery = useApi<RunDetail>('/reading-plans/me/run');
  const run = runQuery.data;
  return (
    <View style={[styles.flex, { backgroundColor: colors.backgroundSecondary }]}>
      <Header title="Plan settings" back />
      {runQuery.isPending ? <Loading /> : null}
      {runQuery.error ? <LoadError what="this plan" onRetry={() => runQuery.refetch()} /> : null}
      {run ? (
        <Page>
          <Section title="Plan">
            <Card>
              <Row label="Plan" value={run.title} />
              <Row
                label="Started"
                value={formatDate(run.start_date, {
                  weekday: 'short',
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                })}
              />
              <Row
                label="Ends"
                value={formatDate(run.end_date, {
                  weekday: 'short',
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                })}
                last
              />
            </Card>
          </Section>
          <Section title="Progress">
            <Card style={styles.progress}>
              <Text style={[text.titleSm, { color: colors.textPrimary }]}>
                Day {run.day_due} of {run.duration} · {run.progress_percent}% read
              </Text>
              <PlanProgress
                percent={run.progress_percent}
                label={`${run.progress_percent}% read`}
              />
              <Text style={[text.label, { color: colors.textSecondary }]}>
                {run.completed_days} of {run.duration} days finished
              </Text>
              {run.status.kind === 'behind' ? null : <StatusChip status={run.status} />}
            </Card>
          </Section>
          <Section title="Reminder">
            <ReminderCard reminder={reminder} />
          </Section>
          <View style={styles.stop}>
            {toast ? <FailureLine message={toast} /> : null}
            <DangerButton title="Stop This Plan" onPress={() => go('settings/stop-confirm')} />
            <Text style={[text.caption, styles.center, { color: colors.textSecondary }]}>
              Stopping removes the plan and its checks. Badges and your streak stay.
            </Text>
          </View>
        </Page>
      ) : null}
      <ConfirmationModal
        visible={!!stopConfirm && !!run}
        title="Stop this plan?"
        icon="alert-circle-outline"
        message={`Your progress in ${run?.title ?? 'this plan'} will be lost, and its reminder turned off. Your badges and streak stay.`}
        buttons={[
          { text: 'Keep reading', style: 'cancel', onPress: () => router.back() },
          { text: 'Stop plan', style: 'destructive', onPress: () => go('plans/my-plans') },
        ]}
        onClose={() => router.back()}
      />
    </View>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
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

function ReminderCard({ reminder }: { reminder: Reminder }) {
  const { colors } = usePalette();
  if (reminder === 'web') {
    return (
      <Card style={styles.message}>
        <Ionicons name="phone-portrait-outline" size={20} color={colors.textSecondary} />
        <Text style={[text.body, styles.flex, { color: colors.textPrimary }]}>
          Reminders are available in the iOS and Android apps.
        </Text>
      </Card>
    );
  }
  const on = reminder === 'on';
  return (
    <View style={styles.section}>
      <Card>
        <Pressable
          accessibilityRole="switch"
          accessibilityLabel="Daily reminder"
          accessibilityState={{ checked: on }}
          onPress={() => go(on ? 'settings/default' : 'settings/reminder-on')}
          style={[
            styles.switchRow,
            {
              borderBottomColor: colors.borderSecondary,
              borderBottomWidth: on ? StyleSheet.hairlineWidth : 0,
            },
          ]}
        >
          <View style={[styles.flex, styles.switchText]}>
            <Text style={[text.body, { color: colors.textPrimary }]}>Daily reminder</Text>
            <Text style={[text.caption, { color: colors.textSecondary }]}>
              A notification on this phone with the day’s reading
            </Text>
          </View>
          <View style={[styles.track, { backgroundColor: on ? colors.gold : colors.borderStrong }]}>
            <View style={[styles.thumb, { alignSelf: on ? 'flex-end' : 'flex-start' }]} />
          </View>
        </Pressable>
        {on ? (
          <RowCard last label="Reminder time, 7:30 AM" onPress={() => undefined}>
            <Text style={[text.body, styles.flex, { color: colors.textPrimary }]}>Time</Text>
            <Text style={[text.body, { color: colors.textSecondary }]}>7:30 AM</Text>
            <Chevron />
          </RowCard>
        ) : null}
      </Card>
      {reminder === 'refused' ? (
        <Card style={styles.messageBlock}>
          <View style={styles.message}>
            <Ionicons name="notifications-off-outline" size={20} color={colors.textSecondary} />
            <Text style={[text.body, styles.flex, { color: colors.textPrimary }]}>
              Notifications are off for VerseMate, so reminders can’t be sent. Turn them on in your
              phone’s settings.
            </Text>
          </View>
          <View style={styles.messageAction}>
            <SecondaryButton title="Open Settings" onPress={() => undefined} />
          </View>
        </Card>
      ) : null}
      {reminder === 'limit' ? (
        <Card style={styles.message}>
          <Ionicons name="information-circle-outline" size={20} color={colors.textSecondary} />
          <Text style={[text.body, styles.flex, { color: colors.textPrimary }]}>
            You can have reminders for up to 8 plans. Turn one off in another plan’s settings to add
            this one.
          </Text>
        </Card>
      ) : null}
      {on ? (
        <Text style={[text.caption, { color: colors.textSecondary }]}>
          Reminders keep coming while you open the app at least once a week.
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  section: { gap: spacing.sm },
  progress: { padding: spacing.lg, gap: spacing.sm },
  value: { flex: 1, textAlign: 'right', paddingVertical: spacing.md },
  switchText: { paddingVertical: spacing.md, gap: 2 },
  message: { flexDirection: 'row', gap: spacing.md, padding: spacing.lg, alignItems: 'flex-start' },
  messageBlock: { paddingBottom: spacing.lg },
  messageAction: { paddingHorizontal: spacing.lg },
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
  thumb: { width: 27, height: 27, borderRadius: 14, backgroundColor: '#ffffff' },
});
