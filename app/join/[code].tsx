/** An invitation to read a plan with friends: who sends it, what to expect, and Join */

import { router, useLocalSearchParams } from 'expo-router';
import type { TFunction } from 'i18next';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { MessageCard } from '@/components/comments/ui';
import { formatPlanDate } from '@/components/reading-plans/format';
import {
  Card,
  Header,
  LoadError,
  Loading,
  Notice,
  Page,
  PlanCover,
  PrimaryButton,
  RowCard,
  Section,
  text,
  usePalette,
  WrongDate,
} from '@/components/reading-plans/ui';
import { Icon, type IconName } from '@/components/ui/Icon';
import { Private } from '@/components/ui/Private';
import { Toast } from '@/components/ui/Toast';
import { useJoining } from '@/hooks/plan-groups';
import type { Standing } from '@/hooks/plan-groups/use-joining';
import { planActionFailureMessage, usePlanReader } from '@/hooks/reading-plans/use-plan-progress';
import type { Invitation } from '@/lib/plan-groups/invitation';
import type { PlanStoreError } from '@/lib/reading-plans/errors';
import { pageSpecs, spacing } from '@/theme/tokens';
import { announce } from '@/utils/announce';

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));

const dayOf = (start: string, today: string) =>
  Math.round((Date.parse(today) - Date.parse(start)) / 86_400_000) + 1;

const whoIsIn = ({ host, people }: Invitation, t: TFunction) => {
  if (!host) return t('invitation.screen.peopleIn', { count: people });
  if (people === 1) return t('invitation.screen.hostIn', { name: host });
  return t('invitation.screen.hostAndOthersIn', { name: host, count: people - 1 });
};

const titleOf = ({ host, plan }: Invitation, t: TFunction) =>
  host
    ? t('invitation.screen.title', { name: host, plan })
    : t('invitation.screen.titleNoName', { plan });

function Fact({
  icon,
  title,
  hint,
  last,
}: {
  icon: IconName;
  title: string;
  hint?: string;
  last?: boolean;
}) {
  const { colors } = usePalette();
  return (
    <RowCard last={last} label={[title, hint].filter(Boolean).join('. ')}>
      <Icon name={icon} size={pageSpecs.rowIconSize} color={colors.textSecondary} />
      <View style={[styles.flex, styles.fact]}>
        <Text style={[text.rowTitle, { color: colors.textPrimary }]}>{title}</Text>
        {hint ? <Text style={[text.label, { color: colors.textSecondary }]}>{hint}</Text> : null}
      </View>
    </RowCard>
  );
}

function Dates({ invitation, joinable }: { invitation: Invitation; joinable: boolean }) {
  const { t, i18n } = useTranslation();
  const { date: today } = usePlanReader();
  const { startDate, durationDays } = invitation;
  const day = Math.min(dayOf(startDate, today), durationDays);
  const nothingMissed = joinable && day > 1;
  return (
    <Fact
      icon="calendar-outline"
      title={t(`invitation.screen.${startDate < today ? 'started' : 'starting'}`, {
        days: durationDays,
        date: formatPlanDate(startDate, i18n.language, {
          weekday: 'long',
          month: 'long',
          day: 'numeric',
        }),
      })}
      hint={
        day < 1
          ? undefined
          : t(`invitation.screen.${nothingMissed ? 'todayNothingMissed' : 'today'}`, { day })
      }
    />
  );
}

function StandingNote({
  standing,
  invitation,
  takesFocus,
}: {
  standing: Standing;
  invitation: Invitation;
  takesFocus: boolean;
}) {
  const { t } = useTranslation();
  const { host, plan } = invitation;
  if (standing === 'already-reading') {
    return (
      <MessageCard
        icon="calendar-outline"
        title={t('invitation.screen.alreadyReading', { plan })}
        body={t('invitation.screen.datesMove')}
        testID="invitation-already-reading"
      />
    );
  }
  if (standing === 'in-another') {
    return (
      <MessageCard
        icon="information-circle-outline"
        title={t('invitation.screen.inAnother', { plan })}
        body={
          host
            ? t('invitation.screen.leaveFirst', { name: host })
            : t('invitation.screen.leaveFirstNoName')
        }
        takesFocus={takesFocus}
        testID="invitation-in-another"
      />
    );
  }
  if (standing === 'full') {
    return (
      <MessageCard
        icon="person-outline"
        title={t('invitation.screen.full')}
        body={t('invitation.screen.readAlone', { plan })}
        takesFocus={takesFocus}
        testID="invitation-full"
      />
    );
  }
  return null;
}

/** It takes the place of the invitation, so a screen reader is told */
function NoLongerAvailable() {
  const { t } = useTranslation();
  const title = t('invitation.screen.unavailable');
  useEffect(() => announce(title), [title]);
  return (
    <Notice
      icon="link-outline"
      title={title}
      body={t('invitation.screen.stillPick')}
      action={
        <PrimaryButton
          title={t('invitation.screen.findPlans')}
          onPress={() => router.replace('/plans')}
          testID="invitation-find-plans"
        />
      }
    />
  );
}

const failureMessage = (error: PlanStoreError) =>
  error.code === 'network' ? 'invitation.screen.failed' : planActionFailureMessage('join', error);

const HANDLED = ['invite_unavailable', 'group_full', 'in_another_group'];

export default function InvitationScreen() {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const { code = '' } = useLocalSearchParams<{ code: string }>();
  const [failure, setFailure] = useState<string | null>(null);
  const hideFailure = useCallback(() => setFailure(null), []);
  const {
    invitation,
    standing,
    signedOut,
    running,
    gone,
    failed,
    wrongDate,
    loading,
    busy,
    answered,
    join,
    retry,
  } = useJoining(code, (error) => {
    if (!HANDLED.includes(error.code)) setFailure(t(failureMessage(error)));
  });
  const joinable = standing === 'open' || standing === 'already-reading';

  const action = (shown: Invitation) => {
    if (joinable) {
      return (
        <PrimaryButton
          title={t('invitation.screen.join')}
          onPress={join}
          disabled={busy}
          testID="invitation-join"
        />
      );
    }
    if (standing === 'in-another') {
      return (
        <PrimaryButton
          title={t('invitation.screen.goToMine')}
          onPress={() => {
            if (running)
              router.push({
                pathname: '/plans/run/[subscriptionId]',
                params: { subscriptionId: running.subscriptionId },
              });
          }}
          testID="invitation-go-to-mine"
        />
      );
    }
    return (
      <PrimaryButton
        title={t('invitation.screen.readOnMyOwn')}
        onPress={() => router.push({ pathname: '/plans/[slug]', params: { slug: shown.slug } })}
        testID="invitation-read-alone"
      />
    );
  };

  const content = () => {
    if (gone) return <NoLongerAvailable />;
    if (wrongDate) return <WrongDate />;
    if (failed)
      return <LoadError what={t('reading_plans.friends.whatInvitation')} onRetry={retry} />;
    if (loading || !invitation) return <Loading />;
    return (
      <Page
        footer={
          <View style={styles.footer}>
            {signedOut ? (
              <Text style={[text.label, styles.center, { color: colors.textSecondary }]}>
                {t('invitation.screen.needAccount')}
              </Text>
            ) : null}
            {action(invitation)}
          </View>
        }
      >
        <Section>
          <Text accessibilityRole="header" style={[text.title, { color: colors.textPrimary }]}>
            {titleOf(invitation, t)}
          </Text>
          <View aria-hidden>
            <PlanCover slug={invitation.slug} title={invitation.plan} size="hero" />
          </View>
          <StandingNote standing={standing} invitation={invitation} takesFocus={answered} />
          <Card>
            <Dates invitation={invitation} joinable={joinable} />
            <Fact last icon="person-outline" title={whoIsIn(invitation, t)} />
          </Card>
        </Section>
        {joinable ? (
          <Section title={t('invitation.screen.whatOthersSee')}>
            <Card>
              <Fact icon="eye-outline" title={t('invitation.screen.seen')} />
              <Fact last icon="eye-off-outline" title={t('invitation.screen.neverSeen')} />
            </Card>
          </Section>
        ) : null}
      </Page>
    );
  };

  return (
    <View style={[styles.flex, { backgroundColor: colors.backgroundPage }]}>
      <Header title={t('invitation.screen.header')} onBack={goBack} />
      <Private style={styles.flex}>{content()}</Private>
      <Toast visible={failure !== null} message={failure ?? ''} kind="error" onHide={hideFailure} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  fact: { paddingVertical: spacing.md },
  footer: { gap: spacing.md },
});
