import { type ReactNode, useState } from 'react';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/Button';
import {
  Chevron,
  FailureLine,
  Loading,
  PrimaryButton,
  RowCard,
  SecondaryButton,
  Sheet,
  text,
  usePalette,
} from '@/components/reading-plans/ui';
import { DrawerWideButton } from '@/components/ui/DrawerWideButton';
import { Icon, type IconName } from '@/components/ui/Icon';
import { drawerSpecs, fontWeights, pageSpecs, spacing } from '@/theme/tokens';
import { go, opens, type Person, useDayTalk, useGroup } from './api';
import { CONTACT, daysFinished, firstName, fullName, HIDDEN_NAME, NOTE_LIMIT } from './copy';
import { ActionRow, Field, PickRow, TextLink } from './parts';
import { PersonPicture } from './people';

const LIST_FACE = 40;
const PERSON_FACE = 72;
const DAY_LIST_HEIGHT = 336;

const REVIEW_TIME = 'Our team looks at reports within 24 hours.';

const usePerson = (id: string) => useGroup().data?.people.find((p) => p.id === id);

function Scrolls({ children }: { children: ReactNode }) {
  return <ScrollView style={styles.scrolls}>{children}</ScrollView>;
}

function Actions({ children }: { children: ReactNode }) {
  return <View style={styles.actions}>{children}</View>;
}

export function PeopleSheet({ onCloseTo }: { onCloseTo: string }) {
  const { colors } = usePalette();
  const group = useGroup().data;
  return (
    <Sheet title="Reading together" onClose={opens(onCloseTo)}>
      {group ? (
        <Scrolls>
          {group.people.map((person) => (
            <View key={person.id}>
              <PersonRow person={person} />
              {person.you && person.hidden ? (
                <View style={styles.hiddenNote}>
                  <Text style={[text.label, { color: colors.textPrimary }]}>
                    {`Our team hid your name and picture. The others see “${HIDDEN_NAME}”. Think this is a mistake? Write to us.`}
                  </Text>
                  <TextLink title={CONTACT} onPress={() => Linking.openURL(`mailto:${CONTACT}`)} />
                </View>
              ) : null}
            </View>
          ))}
        </Scrolls>
      ) : (
        <Loading />
      )}
    </Sheet>
  );
}

function PersonRow({ person }: { person: Person }) {
  const { colors } = usePalette();
  const facts = [
    person.you ? 'You' : null,
    person.host ? 'Host' : null,
    daysFinished(person.finished_days.length),
  ].filter(Boolean);
  return (
    <RowCard
      bare
      label={`${fullName(person)}. ${facts.join('. ')}`}
      onPress={person.you ? undefined : opens('people/person')}
    >
      <PersonPicture person={person} size={LIST_FACE} />
      <View style={[styles.flex, styles.rowText]}>
        <Text style={[text.rowTitle, { color: colors.textPrimary }]}>{fullName(person)}</Text>
        <Text style={[text.label, { color: colors.textSecondary }]}>{facts.join(' · ')}</Text>
      </View>
      {person.you ? null : <Chevron />}
    </RowCard>
  );
}

export function PersonSheet({ personId, onCloseTo }: { personId: string; onCloseTo: string }) {
  const { colors } = usePalette();
  const group = useGroup().data;
  const person = group?.people.find((p) => p.id === personId);
  const host = group?.people.some((p) => p.you && p.host);
  if (!person) return null;
  const name = firstName(person);
  return (
    <Sheet title="Reading together" onBack={opens('people/list')} onClose={opens(onCloseTo)}>
      <View style={styles.personHead}>
        <PersonPicture person={person} size={PERSON_FACE} />
        <Text
          accessibilityRole="header"
          style={[text.titleSm, styles.center, { color: colors.textPrimary }]}
        >
          {fullName(person)}
        </Text>
        <Text style={[text.label, { color: colors.textSecondary }]}>
          {daysFinished(person.finished_days.length)}
        </Text>
      </View>
      <ActionRow
        bare
        icon="flag-outline"
        title={`Report ${name}`}
        hint="Our team looks at it. They aren’t told."
        onPress={opens('people/report-person')}
      />
      <ActionRow
        bare
        icon="ban-outline"
        title={`Block ${name}`}
        hint="You stop seeing each other’s comments"
        onPress={opens('people/block-confirm')}
      />
      {host ? (
        <Actions>
          <DrawerWideButton
            destructive
            icon="person-remove-outline"
            label="Remove from This Plan"
            onPress={opens('settings/remove-confirm')}
          />
        </Actions>
      ) : null}
    </Sheet>
  );
}

export type ReportReason = { id: string; title: string };

const COMMENT_REASONS: ReportReason[] = [
  { id: 'insult', title: 'Insult or bullying' },
  { id: 'hatred', title: 'Hatred' },
  { id: 'sexual', title: 'Sexual content' },
  { id: 'violence', title: 'Violence' },
  { id: 'spam', title: 'Spam' },
  { id: 'worried', title: 'I’m worried about this person' },
  { id: 'else', title: 'Something else' },
];

const PERSON_REASONS: ReportReason[] = [
  { id: 'name', title: 'Their name' },
  { id: 'picture', title: 'Their picture' },
  { id: 'behavior', title: 'Their behavior' },
];

function ReportSheet({
  title,
  intro,
  reasons,
  reason,
  note: written = '',
  tooMany,
  onBack,
  onCloseTo,
  sentTo,
}: {
  title: string;
  intro: string;
  reasons: ReportReason[];
  reason?: string;
  note?: string;
  tooMany?: boolean;
  onBack: () => void;
  onCloseTo: string;
  sentTo: (reason: string) => string;
}) {
  const { colors } = usePalette();
  const [picked, setPicked] = useState(reason);
  const [note, setNote] = useState(written);
  const left = NOTE_LIMIT - note.length;
  return (
    <Sheet title={title} onBack={onBack} onClose={opens(onCloseTo)}>
      <Scrolls>
        <Text style={[text.label, styles.intro, { color: colors.textSecondary }]}>{intro}</Text>
        <View accessibilityRole="radiogroup">
          {reasons.map((r) => (
            <PickRow
              key={r.id}
              bare
              title={r.title}
              picked={r.id === picked}
              onPress={() => setPicked(r.id)}
            />
          ))}
        </View>
        <View style={styles.note}>
          <Field
            label="Add a note, optional"
            placeholder="Add a note (optional)"
            value={note}
            onChange={setNote}
            invalid={left < 0}
          />
          {note.length > 0 ? (
            <Text style={[text.caption, { color: left < 0 ? colors.error : colors.textSecondary }]}>
              {`${note.length} of ${NOTE_LIMIT}`}
            </Text>
          ) : null}
        </View>
      </Scrolls>
      <Actions>
        {tooMany ? <FailureLine message="Not sent. Try again later." /> : null}
        <PrimaryButton
          title="Send Report"
          disabled={!picked || left < 0}
          onPress={() => go(sentTo(picked ?? ''))}
        />
      </Actions>
    </Sheet>
  );
}

export function ReportPersonSheet({ personId, reason }: { personId: string; reason?: string }) {
  const person = usePerson(personId);
  if (!person) return null;
  const name = firstName(person);
  return (
    <ReportSheet
      title={`Report ${name}`}
      intro={`What are you reporting? ${name} isn’t told.`}
      reasons={PERSON_REASONS}
      reason={reason}
      onBack={opens('people/person')}
      onCloseTo="day/with-friends"
      sentTo={() => 'people/report-person-thanks'}
    />
  );
}

export function ReportCommentSheet({
  reason,
  note,
  tooMany,
}: {
  reason?: string;
  note?: string;
  tooMany?: boolean;
}) {
  return (
    <ReportSheet
      title="Report comment"
      intro="Why are you reporting it? Bruno isn’t told."
      reasons={COMMENT_REASONS}
      reason={reason}
      note={note}
      tooMany={tooMany}
      onBack={opens('talk/comment-menu')}
      onCloseTo="talk/comments"
      sentTo={(sent) => (sent === 'worried' ? 'talk/report-worried' : 'talk/report-thanks')}
    />
  );
}

export function ThanksSheet({
  personId,
  body,
  onCloseTo,
}: {
  personId: string;
  body: string;
  onCloseTo: string;
}) {
  const { colors } = usePalette();
  const person = usePerson(personId);
  if (!person) return null;
  const name = firstName(person);
  return (
    <Sheet title="Thank you" onClose={opens(onCloseTo)}>
      <Text style={[text.body, { color: colors.textPrimary }]}>{`${REVIEW_TIME} ${body}`}</Text>
      <Text style={[text.body, styles.paragraph, { color: colors.textSecondary }]}>
        {`You can also block ${name}, so you stop seeing each other’s comments.`}
      </Text>
      <Actions>
        <DrawerWideButton
          destructive
          icon="ban-outline"
          label={`Block ${name}`}
          onPress={opens('people/block-confirm')}
        />
        <SecondaryButton title="Done" onPress={opens(onCloseTo)} />
      </Actions>
    </Sheet>
  );
}

export function CommentMenuSheet({ commentId }: { commentId: string }) {
  const { colors } = usePalette();
  const comment = useDayTalk(3).data?.comments.find((c) => c.id === commentId);
  if (!comment) return null;
  const name = firstName(comment.person);
  return (
    <Sheet title={`${name}’s comment`} onClose={opens('talk/comments')}>
      <Text numberOfLines={3} style={[text.label, styles.intro, { color: colors.textSecondary }]}>
        {comment.text}
      </Text>
      <ActionRow
        bare
        icon="flag-outline"
        title="Report"
        hint="Our team looks at it. They aren’t told."
        onPress={opens('talk/report')}
      />
      <ActionRow
        bare
        icon="ban-outline"
        title={`Block ${name}`}
        hint="You stop seeing each other’s comments"
        onPress={opens('people/block-confirm')}
      />
    </Sheet>
  );
}

const RULES: { icon: IconName; rule: string }[] = [
  { icon: 'heart-outline', rule: 'Be kind. No insults, threats, bullying or hatred.' },
  { icon: 'close', rule: 'No sexual content, profanity, advertising or spam.' },
  { icon: 'warning-outline', rule: 'Nothing that encourages violence, self-harm or crime.' },
  { icon: 'lock-closed-outline', rule: 'Keep other people’s private details out.' },
  { icon: 'book-outline', rule: 'Quoting Scripture is always welcome, hard passages too.' },
];

export function AgreementSheet() {
  const { colors } = usePalette();
  return (
    <Sheet title="Before your first comment" onClose={opens('talk/writing')}>
      <Scrolls>
        <View style={styles.rules}>
          {RULES.map(({ icon, rule }) => (
            <View key={rule} style={styles.rule}>
              <Icon name={icon} size={pageSpecs.rowIconSize} color={colors.textSecondary} />
              <Text style={[text.body, styles.flex, { color: colors.textPrimary }]}>{rule}</Text>
            </View>
          ))}
        </View>
        <Text style={[text.label, styles.paragraph, { color: colors.textSecondary }]}>
          Each comment is sent to OpenAI to be checked before it is posted. Someone from our team
          may read one that is refused or reported.
        </Text>
        <View style={styles.links}>
          <TextLink
            title="Terms of Service"
            onPress={() => Linking.openURL('https://versemate.org/terms')}
          />
          <TextLink
            title="Privacy Policy"
            onPress={() => Linking.openURL('https://versemate.org/privacy')}
          />
        </View>
      </Scrolls>
      <Actions>
        <PrimaryButton title="I’m 13 or older and I agree" onPress={opens('talk/sent')} />
      </Actions>
    </Sheet>
  );
}

type Emergency = [before: string, number: string, after: string];

const helpCopy = {
  us: {
    title: 'You’re not alone',
    lead: 'What you wrote sounds really heavy. We care about you, and we want you to be safe. Please talk to someone now.',
    ways: [
      { title: 'Call 988', url: 'tel:988' },
      { title: 'Text 988', url: 'sms:988' },
    ],
    about: '988 Suicide & Crisis Lifeline\nFree, private, day and night',
    danger: [
      'If you’re in immediate danger, call ',
      '911',
      ' or your local emergency number.',
    ] as Emergency,
    limits:
      'VerseMate is not an emergency service. We didn’t post your comment, and someone from our team may write to you by email.',
  },
  de: {
    title: 'Du bist nicht allein',
    lead: 'Was du geschrieben hast, klingt sehr schwer. Du bist uns wichtig, und wir möchten, dass du sicher bist. Bitte sprich jetzt mit jemandem.',
    ways: [{ title: 'Hilfe in deinem Land finden', url: 'https://findahelpline.com' }],
    about: 'findahelpline.com\nKostenlos, per Telefon oder Chat',
    danger: [
      'Wenn du in unmittelbarer Gefahr bist, ruf den Notruf an, in Deutschland ',
      '112',
      '.',
    ] as Emergency,
    limits:
      'VerseMate ist kein Notfalldienst. Wir haben deinen Kommentar nicht veröffentlicht. Vielleicht schreibt dir jemand aus unserem Team eine E-Mail.',
  },
};

function HelpDetails({ country }: { country: keyof typeof helpCopy }) {
  const { colors } = usePalette();
  const { ways, about } = helpCopy[country];
  return (
    <View style={styles.help}>
      {ways.map((way, i) => {
        const Way = i === 0 ? PrimaryButton : SecondaryButton;
        return <Way key={way.url} title={way.title} onPress={() => Linking.openURL(way.url)} />;
      })}
      <Text style={[text.label, styles.center, { color: colors.textSecondary }]}>{about}</Text>
    </View>
  );
}

function EmergencyLine({ words: [before, number, after] }: { words: Emergency }) {
  const { colors } = usePalette();
  return (
    <Text style={[text.body, styles.strong, { color: colors.textPrimary }]}>
      {before}
      <Text
        accessibilityRole="link"
        onPress={() => Linking.openURL(`tel:${number}`)}
        style={[styles.number, { color: colors.goldText }]}
      >
        {number}
      </Text>
      {after}
    </Text>
  );
}

export function HelpSheet({
  country,
  onCloseTo,
}: {
  country: keyof typeof helpCopy;
  onCloseTo: string;
}) {
  const { colors } = usePalette();
  const words = helpCopy[country];
  return (
    <Sheet title={words.title} onClose={opens(onCloseTo)}>
      <Scrolls>
        <Text style={[text.body, { color: colors.textPrimary }]}>{words.lead}</Text>
        <HelpDetails country={country} />
        <EmergencyLine words={words.danger} />
        <Text style={[text.label, styles.paragraph, { color: colors.textSecondary }]}>
          {words.limits}
        </Text>
      </Scrolls>
    </Sheet>
  );
}

export function WorriedSheet({ personId }: { personId: string }) {
  const { colors } = usePalette();
  const person = usePerson(personId);
  if (!person) return null;
  const name = firstName(person);
  return (
    <Sheet title="Thank you for telling us" onClose={opens('talk/comments')}>
      <Scrolls>
        <Text style={[text.body, { color: colors.textPrimary }]}>
          {`${REVIEW_TIME} You don’t have to wait for us: if you can, reach out to ${name} now.`}
        </Text>
        <HelpDetails country="us" />
        <EmergencyLine
          words={[
            `If ${name} is in immediate danger, call `,
            '911',
            ' or your local emergency number.',
          ]}
        />
        <Text style={[text.label, styles.paragraph, { color: colors.textSecondary }]}>
          988 also helps people who are worried about someone else. VerseMate is not an emergency
          service.
        </Text>
      </Scrolls>
    </Sheet>
  );
}

export function FirstDaySheet({ days }: { days: { id: string; title: string; detail: string }[] }) {
  const { colors } = usePalette();
  const [picked, setPicked] = useState(days[1]?.id);
  return (
    <Sheet title="First day" onClose={opens('plan/page-friends')}>
      <Text style={[text.label, styles.intro, { color: colors.textSecondary }]}>
        Everyone reads the same days, starting on the one you pick.
      </Text>
      <ScrollView style={styles.dayList} accessibilityRole="radiogroup">
        {days.map((day) => (
          <PickRow
            key={day.id}
            bare
            title={day.title}
            detail={day.detail}
            picked={day.id === picked}
            onPress={() => setPicked(day.id)}
          />
        ))}
      </ScrollView>
      <Actions>
        <Text style={[text.label, styles.center, { color: colors.textSecondary }]}>
          Next, you send the invitation. Up to four people can join you.
        </Text>
        <Button fullWidth title="Start and Invite" onPress={opens('day/nobody-joined')} />
      </Actions>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  strong: { fontWeight: fontWeights.semibold, paddingTop: spacing.xl },
  number: { textDecorationLine: 'underline' },
  scrolls: { flexShrink: 1 },
  actions: { paddingTop: drawerSpecs.contentToActions, gap: spacing.md },
  intro: { paddingBottom: drawerSpecs.labelToContent },
  paragraph: { paddingTop: spacing.md },
  rowText: { paddingVertical: spacing.sm },
  hiddenNote: {
    gap: spacing.sm,
    paddingLeft: LIST_FACE + spacing.md,
    paddingBottom: spacing.md,
  },
  personHead: { alignItems: 'center', gap: spacing.xs, paddingBottom: spacing.lg },
  note: { gap: spacing.xs, paddingTop: spacing.md },
  rules: { gap: spacing.md },
  rule: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xl, paddingTop: spacing.md },
  help: { gap: spacing.sm, paddingTop: spacing.xl },
  dayList: { maxHeight: DAY_LIST_HEIGHT },
});
