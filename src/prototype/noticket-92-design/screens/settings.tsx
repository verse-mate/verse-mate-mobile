import { type ReactNode, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { Row } from '@/app/plans/run/[subscriptionId]/settings';
import { formatPlanDate } from '@/components/reading-plans/format';
import { ReminderCard } from '@/components/reading-plans/reminder-card';
import { ReminderCard as WebReminderCard } from '@/components/reading-plans/reminder-card.web';
import {
  Card,
  DangerButton,
  Header,
  Loading,
  Page,
  PlanProgress,
  RowCard,
  SecondaryButton,
  Section,
  StatusChip,
  text,
  usePalette,
} from '@/components/reading-plans/ui';
import { Tappable } from '@/components/ui/Tappable';
import { Toast } from '@/components/ui/Toast';
import { usePlanRun } from '@/hooks/reading-plans/use-plan-progress';
import type { Run } from '@/lib/reading-plans/types';
import { spacing } from '@/theme/tokens';
import { type Group, opens, type Person, RUN_ID, useGroup } from '../api';
import { daysFinished, firstName, fullName, PEOPLE_LIMIT, weekdayDate } from '../copy';
import { ActionRow, Message, SwitchRow } from '../parts';
import { PersonPicture } from '../people';

const FACE = 40;
const FULL_DATE: Intl.DateTimeFormatOptions = {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
};

const fullDate = (date: string) => formatPlanDate(date, 'en-US', FULL_DATE);

function Progress({ run }: { run: Run }) {
  const { colors } = usePalette();
  const started = run.startDate <= run.today;
  return (
    <Section title="Progress">
      <Card style={styles.progress}>
        <Text style={[text.titleSm, { color: colors.textPrimary }]}>
          {started
            ? `Day ${run.dayDue} of ${run.durationDays} · ${run.progressPercent}% read`
            : `Starts ${weekdayDate(run.startDate)}`}
        </Text>
        <PlanProgress percent={run.progressPercent} />
        <Text style={[text.label, { color: colors.textSecondary }]}>
          {`${run.completedDays} of ${run.durationDays} days finished`}
        </Text>
        {started && run.schedule && run.schedule.kind !== 'behind' ? (
          <StatusChip schedule={run.schedule} />
        ) : null}
      </Card>
    </Section>
  );
}

function PersonRow({
  person,
  last,
  removable,
}: {
  person: Person;
  last: boolean;
  removable: boolean;
}) {
  const { colors } = usePalette();
  const facts = [
    person.you ? 'You' : null,
    person.host ? 'Host' : null,
    daysFinished(person.finished_days.length),
  ].filter(Boolean);
  const words = (
    <>
      <PersonPicture person={person} size={FACE} ring={colors.card} />
      <View style={[styles.flex, styles.rowText]}>
        <Text style={[text.rowTitle, { color: colors.textPrimary }]}>{fullName(person)}</Text>
        <Text style={[text.label, { color: colors.textSecondary }]}>{facts.join(' · ')}</Text>
      </View>
    </>
  );
  return (
    <RowCard last={last}>
      {person.you ? (
        <View style={styles.person}>{words}</View>
      ) : (
        <Tappable
          accessibilityRole="button"
          accessibilityLabel={`${fullName(person)}. ${facts.join('. ')}`}
          onPress={opens('people/person')}
          style={styles.person}
        >
          {words}
        </Tappable>
      )}
      {removable ? (
        <Tappable
          accessibilityRole="button"
          accessibilityLabel={`Remove ${firstName(person)}`}
          onPress={opens('settings/remove-confirm')}
          style={styles.remove}
        >
          <Text style={[text.label, { color: colors.error }]}>Remove</Text>
        </Tappable>
      ) : null}
    </RowCard>
  );
}

function People({ group, running }: { group: Group; running: boolean }) {
  const host = group.people.some((p) => p.you && p.host);
  return (
    <Section title="Reading together">
      <Card>
        {group.people.map((person, i) => (
          <PersonRow
            key={person.id}
            person={person}
            last={i === group.people.length - 1}
            removable={host && running && !person.you}
          />
        ))}
      </Card>
    </Section>
  );
}

function Invitation({ group, onCopy }: { group: Group; onCopy: () => void }) {
  const { colors } = usePalette();
  const room = PEOPLE_LIMIT - group.people.length;
  if (room === 0) {
    return (
      <Section title="Invitation">
        <Message
          icon="person-outline"
          title="This plan is full."
          body="Five people can read a plan together. To invite someone else, a person has to leave first."
        />
      </Section>
    );
  }
  return (
    <Section title="Invitation">
      <Card>
        <ActionRow
          icon="person-add-outline"
          title="Invite Friends"
          hint={room === 1 ? 'Room for one more' : `Room for ${room} more`}
          onPress={opens('day/invitation-copied')}
        />
        <ActionRow icon="copy-outline" title="Copy Invitation" onPress={onCopy} />
        <ActionRow
          last
          icon="link-outline"
          title="Replace the Link"
          hint="The link you sent before stops working"
          onPress={opens('settings/replace-link')}
        />
      </Card>
    </Section>
  );
}

function FriendsActivity({ refused }: { refused?: boolean }) {
  const [on, setOn] = useState(!refused);
  return (
    <Section title="Notifications">
      <SwitchRow
        title="Friends’ Activity"
        hint="When a friend joins, reads or writes in the plans you share. At most one a day."
        on={on}
        onChange={refused ? () => undefined : setOn}
      />
      {refused ? (
        <Message
          icon="notifications-off-outline"
          title="Notifications are off for VerseMate, so we can’t tell you. Turn them on in your phone’s settings."
        >
          <View style={styles.openSettings}>
            <SecondaryButton title="Open Settings" onPress={() => void Linking.openSettings()} />
          </View>
        </Message>
      ) : null}
    </Section>
  );
}

export function SettingsScreen({
  failure,
  copied,
  web,
  noticesRefused,
  children,
}: {
  failure?: string;
  copied?: boolean;
  web?: boolean;
  noticesRefused?: boolean;
  children?: ReactNode;
}) {
  const { colors } = usePalette();
  const run = usePlanRun(RUN_ID).data;
  const group = useGroup().data;
  const [showCopied, setShowCopied] = useState(!!copied);
  const host = group?.people.some((p) => p.you && p.host);
  const running = run?.status === 'active';
  const started = !!run && run.startDate <= run.today;
  const Reminder = web ? WebReminderCard : ReminderCard;
  return (
    <View style={[styles.flex, { backgroundColor: colors.backgroundPage }]}>
      <Header title="Plan settings" onBack={opens('day/five-finished')} />
      {run && group ? (
        <Page>
          <Section title="Plan">
            <Card>
              <Row label="Plan" value={run.title} />
              <Row label={started ? 'Started' : 'Starts'} value={fullDate(run.startDate)} />
              <Row label="Ends" value={fullDate(run.endDate)} last={!run.completedAt} />
              {run.completedAt ? (
                <Row label="Finished" value={fullDate(run.completedAt.slice(0, 10))} last />
              ) : null}
            </Card>
          </Section>
          <Progress run={run} />
          <People group={group} running={running} />
          {host && running ? <Invitation group={group} onCopy={() => setShowCopied(true)} /> : null}
          {web ? null : <FriendsActivity refused={noticesRefused} />}
          {running ? (
            <Section title="Reminder">
              <Reminder run={run} />
            </Section>
          ) : null}
          <View style={styles.ends}>
            <View style={styles.end}>
              <DangerButton
                title="Leave Shared Plan"
                icon="log-out-outline"
                onPress={opens('settings/leave')}
              />
              <Text style={[text.caption, styles.center, { color: colors.textSecondary }]}>
                {running
                  ? 'You keep the plan and your progress, and read it alone.'
                  : 'You keep the finished plan, without the people and the comments.'}
              </Text>
            </View>
            {running ? (
              <View style={styles.end}>
                <DangerButton
                  title="Stop This Plan"
                  icon="stop-circle-outline"
                  onPress={opens('settings/stop-shared')}
                />
                <Text style={[text.caption, styles.center, { color: colors.textSecondary }]}>
                  Stopping removes the plan and its checks. Badges and your streak stay.
                </Text>
              </View>
            ) : null}
          </View>
        </Page>
      ) : (
        <Loading />
      )}
      <Toast visible={!!failure} message={failure ?? ''} kind="error" />
      <Toast visible={showCopied} message="Invitation copied" onHide={() => setShowCopied(false)} />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  progress: { padding: spacing.lg, gap: spacing.sm },
  person: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  rowText: { paddingVertical: spacing.sm },
  remove: { minHeight: 44, justifyContent: 'center', paddingLeft: spacing.md },
  openSettings: { paddingTop: spacing.sm },
  ends: { gap: spacing.xxl },
  end: { gap: spacing.sm },
});
