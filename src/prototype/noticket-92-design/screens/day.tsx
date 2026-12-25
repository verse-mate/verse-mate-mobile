import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Checklist, DayStrip, MissedRow } from '@/app/plans/run/[subscriptionId]';
import { formatPlanDate } from '@/components/reading-plans/format';
import {
  Card,
  Chevron,
  Header,
  LoadError,
  Loading,
  Page,
  PrimaryButton,
  Section,
  StatusChip,
  text,
  usePalette,
} from '@/components/reading-plans/ui';
import { Icon } from '@/components/ui/Icon';
import { QuoteBlock } from '@/components/ui/QuoteBlock';
import { Tappable } from '@/components/ui/Tappable';
import { Toast } from '@/components/ui/Toast';
import { usePlanDetail, usePlanRun } from '@/hooks/reading-plans/use-plan-progress';
import type { Run } from '@/lib/reading-plans/types';
import { fontSizes, lineHeights, pageSpecs, spacing } from '@/theme/tokens';
import { type DayTalk, type Group, opens, type Person, RUN_ID, useDayTalk, useGroup } from '../api';
import { commentCount, firstName, hasRead, peopleLabel, startsLabel, talkCopy } from '../copy';
import { StartTag, TextLink } from '../parts';
import { PersonPicture } from '../people';

const FACE = 48;
const FACE_COLUMN = 62;
const WRITER = 24;
const nothing = () => undefined;

function Face({ person, day }: { person: Person; day: number }) {
  const { colors } = usePalette();
  return (
    <View style={styles.face}>
      <PersonPicture person={person} size={FACE} ticked={hasRead(person, day)} />
      <Text numberOfLines={1} style={[text.caption, { color: colors.textSecondary }]}>
        {firstName(person)}
      </Text>
    </View>
  );
}

function Faces({ group, day }: { group: Group; day: number }) {
  return (
    <Tappable
      accessibilityRole="button"
      accessibilityLabel={peopleLabel(group.people, day)}
      onPress={opens('people/list')}
      style={styles.faces}
    >
      {group.people.map((person) => (
        <Face key={person.id} person={person} day={day} />
      ))}
      <View style={styles.facesMore}>
        <Chevron />
      </View>
    </Tappable>
  );
}

function Waiting({ person, day }: { person: Person; day: number }) {
  const { colors } = usePalette();
  return (
    <View style={styles.faces}>
      <Face person={person} day={day} />
      <View style={styles.waiting}>
        <Text style={[text.label, { color: colors.textPrimary }]}>Nobody has joined yet.</Text>
        <TextLink title="Invite again" onPress={opens('day/invitation-copied')} />
      </View>
    </View>
  );
}

function TalkDoor({ talk }: { talk: DayTalk }) {
  const { colors } = usePalette();
  const writers = [...new Map(talk.comments.map((c) => [c.person.id, c.person])).values()];
  const count = commentCount(talk.comments.length);
  return (
    <Section title={talkCopy.en.title}>
      <Tappable
        accessibilityRole="button"
        accessibilityLabel={`${talkCopy.en.title}. ${talk.question} ${count}`}
        onPress={opens(talk.comments.length > 0 ? 'talk/comments' : 'talk/empty')}
      >
        <Card style={styles.door}>
          <QuoteBlock fontSize={fontSizes.body} lineHeight={lineHeights.body}>
            <Text style={[text.body, { color: colors.textPrimary }]}>{talk.question}</Text>
          </QuoteBlock>
          <View style={styles.doorFoot}>
            {writers.length > 0 ? (
              <View style={styles.writers}>
                {writers.map((person) => (
                  <PersonPicture key={person.id} person={person} size={WRITER} />
                ))}
              </View>
            ) : null}
            <Text style={[text.label, styles.flex, { color: colors.textSecondary }]}>{count}</Text>
            <Chevron />
          </View>
        </Card>
      </Tappable>
    </Section>
  );
}

function Status({ run, shared }: { run: Run; shared: boolean }) {
  if (run.startDate > run.today) return <StartTag label={startsLabel(run.startDate, run.today)} />;
  if (run.schedule?.kind === 'behind') {
    return (
      <MissedRow
        count={run.schedule.count}
        hint={shared ? `Read ${run.schedule.count === 1 ? 'it' : 'them'} when you can.` : undefined}
        onPress={opens('day/missed-shared')}
      />
    );
  }
  return run.schedule ? <StatusChip schedule={run.schedule} /> : null;
}

export function DayScreen({
  dayNumber,
  toast,
  menu = 'day/menu-shared',
  children,
}: {
  dayNumber?: number;
  toast?: string;
  menu?: string;
  children?: ReactNode;
}) {
  const { colors, header } = usePalette();
  const runQuery = usePlanRun(RUN_ID);
  const run = runQuery.data;
  const plan = usePlanDetail(run?.slug ?? '').data;
  const group = useGroup().data;
  const number = dayNumber ?? run?.dayDue ?? null;
  const talk = useDayTalk(group ? number : null).data;
  const day = plan?.days.find((d) => d.dayNumber === number);
  const progress = run?.days.find((d) => d.dayNumber === number);

  if (runQuery.isError) {
    return (
      <View style={[styles.flex, { backgroundColor: colors.backgroundPage }]}>
        <Header title="Reading Plans" onBack={nothing} />
        <LoadError what="this plan" onRetry={() => runQuery.refetch()} />
      </View>
    );
  }
  const waiting = group === undefined || (group !== null && talk === undefined);
  if (!run || !day || !progress || waiting) {
    return (
      <View style={[styles.flex, { backgroundColor: colors.backgroundPage }]}>
        <Header title="" onBack={nothing} />
        <Loading />
      </View>
    );
  }

  const me = group?.people.find((p) => p.you);
  const active = run.status === 'active';
  const alone = group && group.people.length === 1 ? group.people[0] : undefined;
  const next = day.segments.find((s) => !progress.ticked.includes(s.position));
  const action = progress.complete
    ? 'Read Again'
    : next && progress.ticked.length > 0
      ? `Continue with ${next.label}`
      : 'Start Reading';
  const more = active ? (
    <Tappable
      accessibilityRole="button"
      accessibilityLabel="More options"
      hitSlop={spacing.sm}
      onPress={opens(menu)}
      style={styles.iconButton}
    >
      <Icon name="ellipsis-horizontal" size={header.iconSize} color={header.iconColor} />
    </Tappable>
  ) : null;

  return (
    <View style={[styles.flex, { backgroundColor: colors.backgroundPage }]}>
      <Header title={run.title} onBack={opens('plans/starts-later')} right={more} />
      <DayStrip
        run={run}
        selected={day.dayNumber}
        since={me?.joined_on}
        onSelect={opens('day/with-friends')}
      />
      <Page footer={<PrimaryButton title={action} onPress={nothing} />}>
        <Section>
          {alone ? <Waiting person={alone} day={day.dayNumber} /> : null}
          {group && !alone ? <Faces group={group} day={day.dayNumber} /> : null}
          <View style={styles.titleBlock}>
            <Text style={[text.label, { color: colors.textSecondary }]}>
              {`Day ${day.dayNumber} of ${run.durationDays} · ${formatPlanDate(
                progress.date,
                'en-US',
                { weekday: 'long', month: 'short', day: 'numeric' }
              )}`}
            </Text>
            <Text accessibilityRole="header" style={[text.title, { color: colors.textPrimary }]}>
              {progress.title}
            </Text>
          </View>
          <Status run={run} shared={!!group} />
          <Checklist
            day={day}
            progress={progress}
            editable={active}
            onToggle={nothing}
            onOpen={nothing}
          />
          {progress.complete ? (
            <View style={styles.doneNote}>
              <Icon
                name="checkmark-circle"
                size={pageSpecs.rowIconSize}
                color={colors.textSecondary}
              />
              <Text style={[text.label, styles.flex, { color: colors.textSecondary }]}>
                You finished this day. Reading it again changes nothing.
              </Text>
            </View>
          ) : null}
        </Section>
        {talk ? <TalkDoor talk={talk} /> : null}
      </Page>
      <Toast visible={!!toast} message={toast ?? ''} />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  titleBlock: { gap: spacing.xs },
  doneNote: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' },
  faces: {
    flexDirection: 'row',
    gap: spacing.xs,
    marginLeft: -(FACE_COLUMN - FACE) / 2,
    marginBottom: spacing.sm,
  },
  face: {
    width: FACE_COLUMN,
    minWidth: FACE,
    flexShrink: 1,
    alignItems: 'center',
    gap: spacing.sm,
  },
  facesMore: { flex: 1, height: FACE, alignItems: 'flex-end', justifyContent: 'center' },
  waiting: { justifyContent: 'center', gap: spacing.xs, height: FACE },
  door: { padding: pageSpecs.boxPadding, gap: spacing.lg },
  doorFoot: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  writers: { flexDirection: 'row', gap: spacing.xs },
});
