import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { CommentsChoiceDialog } from '@/components/plan-groups/comments-choice';
import { FriendsActivitySection } from '@/components/plan-groups/friends-activity';
import { PeopleFailure } from '@/components/plan-groups/people';
import { type PeopleStep, PeopleSteps } from '@/components/plan-groups/people-steps';
import { InvitationSection, PeopleSection } from '@/components/plan-groups/settings-sections';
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
import { useInviting, usePlanGroup } from '@/hooks/plan-groups';
import {
  planActionFailureMessage,
  planLoadFailure,
  useLeaveGoneRun,
  usePlanRun,
  useStopPlan,
} from '@/hooks/reading-plans/use-plan-progress';
import { useLargeText } from '@/hooks/use-large-text';
import { trackPlanGroupLeft } from '@/lib/analytics/plan-group-events';
import { trackReadingPlanStopped } from '@/lib/analytics/reading-plan-events';
import type { Person } from '@/lib/comments/person';
import { youHost } from '@/lib/plan-groups/group';
import { spacing } from '@/theme/tokens';

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/plans'));

const FULL_DATE: Intl.DateTimeFormatOptions = {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
};

const LONG_DATE: Intl.DateTimeFormatOptions = {
  weekday: 'long',
  month: 'long',
  day: 'numeric',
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
  const groupQuery = usePlanGroup(run?.groupId ?? null);
  const group = run?.groupId ? groupQuery.data : undefined;
  const [people, setPeople] = useState<PeopleStep | null>(null);
  const [focused, setFocused] = useState<{ id: string }>();
  const here = useRef(false);
  useFocusEffect(
    useCallback(() => {
      here.current = true;
      return () => {
        here.current = false;
      };
    }, [])
  );
  const inviting = useInviting({
    run,
    group,
    atOnce: false,
    onFailed: (error) => setFailure(t(planActionFailureMessage('invite', error))),
  });

  useEffect(() => {
    if (params.stop !== '1') return;
    setConfirming(true);
    router.setParams({ stop: undefined });
  }, [params.stop]);

  const stop = (deleteComments = false) => {
    if (!run) return;
    setConfirming(false);
    setFailure(null);
    stopPlan.mutate(
      { subscriptionId, deleteComments },
      {
        onSuccess: () => {
          trackReadingPlanStopped({ slug: run.slug, day: run.dayDue });
          if (run.groupId) trackPlanGroupLeft({ slug: run.slug, how: 'stopped' });
          router.dismissTo('/plans');
        },
        onError: (error) => setFailure(t(planActionFailureMessage('stop', error))),
      }
    );
  };

  const focusAfter = ({ id }: Person) => {
    if (!group) return;
    const at = group.people.findIndex((person) => person.id === id);
    const next = group.people[at + 1] ?? group.people[at - 1];
    setFocused(next && { id: next.id });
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
              label={t(
                run.startsOn ? 'reading_plans.friends.starts' : 'reading_plans.settings.started'
              )}
              value={formatPlanDate(run.startDate, i18n.language, FULL_DATE)}
            />
            <Row
              label={t('reading_plans.settings.ends')}
              value={formatPlanDate(run.endDate, i18n.language, FULL_DATE)}
              last={!run.completedAt}
            />
            {run.completedAt ? (
              <Row
                label={t('reading_plans.friends.finished')}
                value={formatPlanDate(run.completedAt, i18n.language, FULL_DATE)}
                last
              />
            ) : null}
          </Card>
        </Section>
        <Section title={t('reading_plans.settings.progressSection')}>
          <Card style={styles.progress}>
            <Text style={[text.titleSm, { color: colors.textPrimary }]}>
              {run.startsOn
                ? t('reading_plans.friends.startsHeading', {
                    date: formatPlanDate(run.startsOn, i18n.language, LONG_DATE),
                  })
                : t('reading_plans.settings.progressHeading', {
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
            {!run.startsOn && run.schedule && run.schedule.kind !== 'behind' ? (
              <StatusChip schedule={run.schedule} />
            ) : null}
          </Card>
        </Section>
        {group ? (
          <PeopleSection
            group={group}
            focused={focused}
            onOpen={(only) => setPeople({ kind: 'people', only })}
          />
        ) : null}
        {run.groupId && !group && groupQuery.isError ? (
          <Section title={t('reading_plans.friends.together')}>
            <PeopleFailure onRetry={() => void groupQuery.refetch()} />
          </Section>
        ) : null}
        {group && youHost(group) && run.status === 'active' ? (
          <InvitationSection group={group} onInvite={inviting.invite} onCopy={inviting.copy} />
        ) : null}
        {group ? <FriendsActivitySection /> : null}
        {run.status === 'active' ? (
          <Section title={t('reading_plans.settings.reminderSection')}>
            <ReminderCard run={run} />
          </Section>
        ) : null}
        {group || run.status === 'active' ? (
          <View style={styles.ends}>
            {group ? (
              <View style={styles.stop}>
                <DangerButton
                  title={t('reading_plans.friends.leave.row')}
                  icon="log-out-outline"
                  onPress={() => setPeople({ kind: 'leave' })}
                  disabled={people?.kind === 'leaving'}
                  testID="plan-leave"
                />
                <Text style={[text.caption, styles.center, { color: colors.textSecondary }]}>
                  {t(
                    `reading_plans.friends.leave.${run.status === 'active' ? 'note' : 'noteFinished'}`
                  )}
                </Text>
              </View>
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
      {group && run ? (
        <PeopleSteps
          step={people}
          onStep={setPeople}
          group={group}
          run={run}
          onLeft={() => {
            if (here.current) goBack();
          }}
          onRemoved={focusAfter}
        />
      ) : null}
      {confirming && run?.groupId ? (
        <CommentsChoiceDialog
          icon="alert-circle-outline"
          words={{
            title: t('reading_plans.stop.title'),
            message: t('reading_plans.friends.stop.message', { plan: run.title }),
            confirm: t('reading_plans.stop.confirm'),
            confirmDeleting: t('reading_plans.friends.stop.confirmDeleting'),
            cancel: t('reading_plans.stop.cancel'),
          }}
          onConfirm={stop}
          onClose={() => setConfirming(false)}
        />
      ) : null}
      <ConfirmationModal
        visible={confirming && !!run && !run.groupId}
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
            onPress: () => stop(),
            testID: 'plan-stop-confirm',
          },
        ]}
        onClose={() => setConfirming(false)}
      />
    </View>
  );
}

function Row({ label, value, last }: { label: string; value: string; last?: boolean }) {
  const { colors } = usePalette();
  const under = useLargeText();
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
  ends: { gap: spacing.xxl },
  stop: { gap: spacing.sm },
});
