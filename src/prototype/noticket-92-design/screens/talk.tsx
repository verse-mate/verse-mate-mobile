import { type ReactNode, useRef, useState } from 'react';
import type { ScrollViewInstance } from 'react-native';
import { ActivityIndicator, Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@/components/Button';
import {
  FailureLine,
  Header,
  LoadError,
  Loading,
  Sheet,
  text,
  usePalette,
} from '@/components/reading-plans/ui';
import { DrawerWideButton } from '@/components/ui/DrawerWideButton';
import { Icon, type IconName } from '@/components/ui/Icon';
import { QuoteBlock } from '@/components/ui/QuoteBlock';
import { Tappable } from '@/components/ui/Tappable';
import {
  fontSizes,
  fontWeights,
  iconSizes,
  interaction,
  lineHeights,
  pageSpecs,
  spacing,
} from '@/theme/tokens';
import { type Comment, opens, useDayTalk } from '../api';
import { COMMENT_LIMIT, CONTACT, firstName, type Language, talkCopy, timeOf } from '../copy';
import { Field, Message, TextLink } from '../parts';
import { PersonPicture } from '../people';

const FACE = 40;
const FACE_REACH = (interaction.minTapSize - FACE) / 2;
const KEYBOARD = 336;
const DAY = 3;

export type Answer = 'checking' | 'failed' | 'refused' | 'helped' | 'stopped' | 'too-many';

const openTerms = () => Linking.openURL('https://versemate.org/terms');
const writeToTeam = () => Linking.openURL(`mailto:${CONTACT}`);

function StatusLine({ icon, children }: { icon: IconName; children: ReactNode }) {
  const { colors } = usePalette();
  return (
    <View style={styles.statusLine}>
      <Icon name={icon} size={iconSizes.small} color={colors.textSecondary} />
      <Text style={[text.label, styles.flex, { color: colors.textSecondary }]}>{children}</Text>
    </View>
  );
}

function OwnStatus({ status }: { status: Comment['status'] }) {
  if (status === 'checking') {
    return <StatusLine icon="time-outline">Being checked. Only you can see it.</StatusLine>;
  }
  if (status === 'not-sent') {
    return (
      <View style={styles.status}>
        <StatusLine icon="alert-circle-outline">Not sent. Only you can see it.</StatusLine>
        <View style={styles.statusActions}>
          <Button title="Send Again" variant="quiet" onPress={opens('talk/being-checked')} />
        </View>
      </View>
    );
  }
  if (status === 'refused') {
    return (
      <View style={styles.status}>
        <StatusLine icon="information-circle-outline">
          This can’t be published because of our community rules. Only you can see it.
        </StatusLine>
        <TextLink title="Community rules" onPress={openTerms} />
        <View style={styles.statusActions}>
          <Button title="Edit Comment" variant="quiet" onPress={opens('talk/writing')} />
          <Button title="Discard" variant="quiet" onPress={opens('talk/comments')} />
        </View>
      </View>
    );
  }
  if (status === 'removed') {
    return (
      <View style={styles.status}>
        <StatusLine icon="information-circle-outline">
          Removed because of our community rules. Only you can see it.
        </StatusLine>
        <View style={styles.statusLinks}>
          <TextLink title="Community rules" onPress={openTerms} />
          <TextLink title={CONTACT} onPress={writeToTeam} />
        </View>
      </View>
    );
  }
  return null;
}

function CommentBlock({
  comment,
  today,
  language,
  onOwnOptions,
}: {
  comment: Comment;
  today: string;
  language: Language;
  onOwnOptions: () => void;
}) {
  const { colors } = usePalette();
  const { person, status } = comment;
  const name = person.you ? talkCopy[language].you : firstName(person);
  const seen = status === 'published';
  const openPerson = person.you ? undefined : opens('people/person');
  return (
    <View style={styles.comment}>
      <Tappable
        accessibilityRole={openPerson ? 'button' : undefined}
        accessibilityLabel={openPerson ? `Options for ${name}` : name}
        disabled={!openPerson}
        onPress={openPerson}
        style={styles.face}
      >
        <PersonPicture person={person} size={FACE} />
      </Tappable>
      <View style={styles.flex}>
        <View style={styles.commentHead}>
          <Text
            numberOfLines={1}
            onPress={openPerson}
            style={[text.label, styles.author, { color: colors.textPrimary }]}
          >
            {name}
          </Text>
          <Text style={[text.caption, styles.flex, { color: colors.textSecondary }]}>
            {timeOf(comment, today, language)}
          </Text>
          <Tappable
            accessibilityRole="button"
            accessibilityLabel={
              person.you ? 'Options for your comment' : `Options for ${name}’s comment`
            }
            onPress={person.you ? onOwnOptions : opens('talk/comment-menu')}
            style={styles.options}
          >
            <Icon
              name="ellipsis-horizontal"
              size={iconSizes.control}
              color={colors.textSecondary}
            />
          </Tappable>
        </View>
        <Text style={[text.body, { color: seen ? colors.textPrimary : colors.textSecondary }]}>
          {comment.text}
        </Text>
        <OwnStatus status={status} />
      </View>
    </View>
  );
}

const lengthProblem = (draft: string) => {
  if (draft.length > 0 && draft.trim().length === 0) return 'Write something first.';
  const over = draft.trim().length - COMMENT_LIMIT;
  if (over <= 0) return null;
  const written = draft.trim().length.toLocaleString('en-US');
  return `${written} of 1,000 characters. Take out ${over} to send it.`;
};

function AnswerAbove({ answer }: { answer?: Answer }) {
  if (answer === 'failed') {
    return <FailureLine message="Not sent. Check your connection and try again." />;
  }
  if (answer === 'too-many') {
    return (
      <FailureLine message="Not sent. That’s a lot of comments in a few minutes. Try again later." />
    );
  }
  if (answer === 'refused') {
    return (
      <Message
        icon="information-circle-outline"
        title="We can’t publish this comment because of our community rules."
        body="You can change it and send it again. Our team may read it, and will publish it if this was a mistake."
      >
        <TextLink title="Community rules" onPress={openTerms} />
      </Message>
    );
  }
  if (answer === 'helped') {
    return (
      <Message
        icon="heart-outline"
        title="Help is here any time, day and night."
        body="We didn’t post your comment."
      >
        <View style={styles.statusLinks}>
          <TextLink title="Call 988" onPress={() => Linking.openURL('tel:988')} />
          <TextLink title="Text 988" onPress={() => Linking.openURL('sms:988')} />
        </View>
      </Message>
    );
  }
  if (answer === 'stopped') {
    return (
      <Message
        icon="information-circle-outline"
        title="Commenting is turned off for your account."
        body="Your plans and everything else work as before. Questions? Write to us."
      >
        <TextLink title={CONTACT} onPress={writeToTeam} />
      </Message>
    );
  }
  return null;
}

function Composer({
  written,
  answer,
  keyboard,
  language,
}: {
  written: string;
  answer?: Answer;
  keyboard?: boolean;
  language: Language;
}) {
  const { colors } = usePalette();
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState(written);
  const words = talkCopy[language];
  const problem = lengthProblem(draft);
  const checking = answer === 'checking';
  const stopped = answer === 'stopped';
  const unchanged = answer === 'refused' && draft === written;
  return (
    <>
      <View
        style={[
          styles.composer,
          {
            backgroundColor: colors.backgroundPage,
            borderTopColor: colors.borderSecondary,
            paddingBottom: keyboard ? spacing.md : insets.bottom + spacing.md,
          },
        ]}
      >
        <AnswerAbove answer={answer} />
        <Field
          label={words.write}
          placeholder={words.write}
          value={draft}
          onChange={setDraft}
          editable={!checking && !stopped}
          invalid={!!problem && draft.trim().length > 0}
        />
        {stopped ? null : (
          <View style={[styles.composerFoot, draft.length > 0 && styles.composerFootTall]}>
            {checking ? <ActivityIndicator size="small" color={colors.goldText} /> : null}
            <Text
              accessibilityLiveRegion="polite"
              style={[
                problem || checking ? text.label : text.caption,
                styles.flex,
                { color: problem ? colors.error : colors.textSecondary },
              ]}
            >
              {checking ? 'Checking your comment' : (problem ?? words.audience)}
            </Text>
            {draft.length > 0 ? (
              <Button
                title={words.send}
                disabled={!!problem || checking || unchanged}
                onPress={opens('talk/agreement')}
              />
            ) : null}
          </View>
        )}
      </View>
      {keyboard ? (
        <View style={[styles.keyboard, { backgroundColor: colors.control }]}>
          <Text style={[text.caption, { color: colors.textSecondary }]}>Phone keyboard</Text>
        </View>
      ) : null}
    </>
  );
}

export function TalkScreen({
  draft = '',
  answer,
  keyboard,
  sent,
  language = 'en',
  children,
}: {
  draft?: string;
  answer?: Answer;
  keyboard?: boolean;
  sent?: boolean;
  language?: Language;
  children?: ReactNode;
}) {
  const { colors } = usePalette();
  const scroller = useRef<ScrollViewInstance>(null);
  const [ownMenu, setOwnMenu] = useState(false);
  const query = useDayTalk(DAY);
  const talk = query.data;
  const words = talkCopy[language];
  const atEnd =
    keyboard ||
    sent ||
    answer === 'helped' ||
    !!draft ||
    talk?.comments.some((c) => c.status !== 'published');
  return (
    <View style={[styles.flex, { backgroundColor: colors.backgroundPage }]}>
      <Header title={words.title} onBack={opens('day/five-finished')} />
      {query.isError ? <LoadError what="the comments" onRetry={() => query.refetch()} /> : null}
      {query.isPending ? <Loading /> : null}
      {talk ? (
        <>
          <ScrollView
            ref={scroller}
            style={styles.flex}
            contentContainerStyle={styles.page}
            onContentSizeChange={() => {
              if (atEnd) scroller.current?.scrollToEnd({ animated: false });
            }}
            onLayout={() => {
              if (atEnd) scroller.current?.scrollToEnd({ animated: false });
            }}
          >
            <View style={styles.question}>
              <Text style={[text.label, { color: colors.textSecondary }]}>
                {`${words.day} ${talk.day} · ${talk.day_title}`}
              </Text>
              <QuoteBlock fontSize={fontSizes.bodyLarge} lineHeight={lineHeights.bodyLarge}>
                <Text
                  accessibilityRole="header"
                  style={[styles.questionText, { color: colors.textPrimary }]}
                >
                  {talk.question}
                </Text>
              </QuoteBlock>
            </View>
            {talk.comments.map((comment) => (
              <CommentBlock
                key={comment.id}
                comment={comment}
                today={talk.today}
                language={language}
                onOwnOptions={() => setOwnMenu(true)}
              />
            ))}
            {talk.comments.length === 0 ? (
              <Text style={[text.body, { color: colors.textSecondary }]}>
                No comments yet. Yours can be the first.
              </Text>
            ) : null}
          </ScrollView>
          <Composer written={draft} answer={answer} keyboard={keyboard} language={language} />
        </>
      ) : null}
      {ownMenu ? (
        <Sheet title="Your comment" onClose={() => setOwnMenu(false)}>
          <DrawerWideButton
            destructive
            icon="trash-outline"
            label="Delete"
            onPress={opens('talk/delete-confirm')}
          />
        </Sheet>
      ) : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  page: {
    paddingHorizontal: pageSpecs.sidePadding,
    paddingTop: pageSpecs.topGap,
    paddingBottom: spacing.xxl,
    gap: spacing.xxl,
  },
  question: { gap: spacing.md },
  questionText: { fontSize: fontSizes.bodyLarge, lineHeight: lineHeights.bodyLarge },
  comment: { flexDirection: 'row', gap: spacing.md },
  face: { alignSelf: 'flex-start', padding: FACE_REACH, margin: -FACE_REACH },
  commentHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  author: { fontWeight: fontWeights.semibold, flexShrink: 1 },
  options: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: -spacing.md,
    marginRight: -spacing.md,
  },
  status: { gap: spacing.md },
  statusLine: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    paddingTop: spacing.sm,
  },
  statusLinks: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xl },
  statusActions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  composer: {
    paddingHorizontal: pageSpecs.sidePadding,
    paddingTop: spacing.md,
    gap: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  composerFoot: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  composerFootTall: { minHeight: 48 },
  keyboard: { height: KEYBOARD, alignItems: 'center', justifyContent: 'center' },
});
