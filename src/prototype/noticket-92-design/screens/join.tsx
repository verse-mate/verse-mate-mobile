import { StyleSheet, Text, View } from 'react-native';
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
} from '@/components/reading-plans/ui';
import { Icon, type IconName } from '@/components/ui/Icon';
import { Toast } from '@/components/ui/Toast';
import { pageSpecs, spacing } from '@/theme/tokens';
import { type Invitation, opens, useInvitation } from '../api';
import { HIDDEN_NAME, weekdayDate } from '../copy';
import { Message } from '../parts';

const nothing = () => undefined;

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
    <RowCard last={last}>
      <Icon name={icon} size={pageSpecs.rowIconSize} color={colors.textSecondary} />
      <View style={[styles.flex, styles.fact]}>
        <Text style={[text.rowTitle, { color: colors.textPrimary }]}>{title}</Text>
        {hint ? <Text style={[text.label, { color: colors.textSecondary }]}>{hint}</Text> : null}
      </View>
    </RowCard>
  );
}

function whoIsIn({ host, people_count }: Invitation) {
  const others = people_count - 1;
  if (host.hidden) return people_count === 1 ? '1 person is in' : `${people_count} people are in`;
  if (others === 0) return `${host.first_name} is in`;
  return `${host.first_name} and ${others} ${others === 1 ? 'other' : 'others'} are in`;
}

function startHint({ start_date, today, day_due }: Invitation, joinable: boolean) {
  if (start_date > today) return undefined;
  return joinable
    ? `Today is day ${day_due}. The days before it aren’t missed.`
    : `Today is day ${day_due}.`;
}

function standingNote({ standing, plan, host }: Invitation) {
  if (standing === 'already-reading') {
    return (
      <Message
        icon="calendar-outline"
        title={`You’re already reading ${plan.title}.`}
        body="If you join, your plan moves to these dates and keeps everything you’ve read."
      />
    );
  }
  if (standing === 'in-another') {
    return (
      <Message
        icon="information-circle-outline"
        title={`You’re already reading ${plan.title} with other friends.`}
        body={`To join ${host.hidden ? 'this one' : host.first_name}, leave that plan in its settings, then open this invitation again. You keep what you’ve read.`}
      />
    );
  }
  if (standing === 'full') {
    return (
      <Message
        icon="person-outline"
        title="This group is full."
        body={`Five people can read a plan together. You can read ${plan.title} on your own.`}
      />
    );
  }
  return null;
}

const ACTIONS: Record<Invitation['standing'], { title: string; to: string }> = {
  open: { title: 'Join', to: 'day/joined-late' },
  'already-reading': { title: 'Join', to: 'day/joined-late' },
  'in-another': { title: 'Go to My Shared Plan', to: 'day/with-friends' },
  full: { title: 'Read It on My Own', to: 'plan/page-friends' },
};

export function JoinScreen({ signedOut, failure }: { signedOut?: boolean; failure?: string }) {
  const { colors } = usePalette();
  const query = useInvitation();
  const invitation = query.data;
  const gone = query.error?.code === 'invitation-unavailable';
  const joinable = invitation?.standing === 'open' || invitation?.standing === 'already-reading';
  const action = invitation ? ACTIONS[invitation.standing] : null;
  return (
    <View style={[styles.flex, { backgroundColor: colors.backgroundPage }]}>
      <Header title="Invitation" onBack={nothing} />
      {query.isPending ? <Loading /> : null}
      {gone ? (
        <Notice
          icon="link-outline"
          title="This invitation is no longer available"
          body="You can still pick a plan and start reading today."
          action={<PrimaryButton title="Find Plans" onPress={opens('plan/page-friends')} />}
        />
      ) : null}
      {query.isError && !gone ? (
        <LoadError what="this invitation" onRetry={() => query.refetch()} />
      ) : null}
      {invitation && action ? (
        <Page
          footer={
            <View style={styles.footer}>
              {signedOut ? (
                <Text style={[text.label, styles.center, { color: colors.textSecondary }]}>
                  You need a VerseMate account to join. It’s free.
                </Text>
              ) : null}
              <PrimaryButton
                title={action.title}
                onPress={opens(signedOut ? 'auth/sign-in-from-invitation' : action.to)}
              />
            </View>
          }
        >
          <Section>
            <Text accessibilityRole="header" style={[text.title, { color: colors.textPrimary }]}>
              {`${invitation.host.hidden ? `A ${HIDDEN_NAME}` : invitation.host.first_name} invited you to read ${invitation.plan.title}`}
            </Text>
            <PlanCover slug={invitation.plan.slug} title={invitation.plan.title} size="hero" />
            {standingNote(invitation)}
            <Card>
              <Fact
                icon="calendar-outline"
                title={`${invitation.plan.duration_days} days, ${invitation.start_date <= invitation.today ? 'started' : 'starting'} ${weekdayDate(invitation.start_date)}`}
                hint={startHint(invitation, joinable)}
              />
              <Fact last icon="person-outline" title={whoIsIn(invitation)} />
            </Card>
          </Section>
          {joinable ? (
            <Section title="What the others will see">
              <Card>
                <Fact
                  icon="eye-outline"
                  title="Your name and picture, the days you finish and your comments"
                />
                <Fact
                  last
                  icon="eye-off-outline"
                  title="Never your notes, highlights or other plans"
                />
              </Card>
            </Section>
          ) : null}
        </Page>
      ) : null}
      <Toast visible={!!failure} message={failure ?? ''} kind="error" />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  fact: { paddingVertical: spacing.md },
  footer: { gap: spacing.md },
});
