/**
 * The box to write a comment in, at the bottom of a conversation, with the line that says who
 * will read it and, above the box, what the server answered to the last one.
 */

import { type ReactNode, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@/components/Button';
import { FailureLine, text, usePalette } from '@/components/reading-plans/ui';
import type { CommentAnswer, SendComment } from '@/hooks/comments';
import { COMMENT_LIMIT, CONTACT, type LengthProblem, TERMS_URL } from '@/lib/comments/rules';
import { controlSpecs, pageSpecs, spacing } from '@/theme/tokens';
import { announce } from '@/utils/announce';
import { openLink } from '@/utils/open-link';
import { AgreementSheet } from './agreement-sheet';
import { useWaysToGetHelp } from './help-sheet';
import { GrowingField, LinkRow, MessageCard, PageLink, Private, TextLink, WrittenText } from './ui';

export function Composer({ talk, audience }: { talk: SendComment; audience: string }) {
  const { t, i18n } = useTranslation();
  const { colors } = usePalette();
  const insets = useSafeAreaInsets();
  const { draft, problem, sending, answer, agreement } = talk;
  const label = t('comments.box.label');
  const stopped = answer === 'stopped';
  const warning = problem && problemText(problem, t, i18n.language);

  useEffect(() => {
    if (warning) announce(warning);
  }, [warning]);

  return (
    <>
      <Private
        style={[
          styles.composer,
          {
            backgroundColor: colors.backgroundPage,
            borderTopColor: colors.borderSecondary,
            paddingBottom: insets.bottom + spacing.md,
          },
        ]}
      >
        {talk.helped ? <HelpCard /> : null}
        {answer ? <Answer answer={answer} /> : null}
        {stopped ? (
          draft ? (
            <WrittenText value={draft} label={label} />
          ) : null
        ) : (
          <>
            <GrowingField
              ref={talk.box}
              value={draft}
              onChangeText={talk.setDraft}
              editable={!sending}
              invalid={problem?.kind === 'tooLong'}
              accessibilityLabel={label}
              accessibilityHint={audience}
              placeholder={label}
              testID="comment-box"
            />
            <View style={[styles.foot, draft.length > 0 && styles.footWithButton]}>
              {sending ? <ActivityIndicator size="small" color={colors.goldText} /> : null}
              <Text
                style={[
                  warning || sending ? text.label : text.caption,
                  styles.footWords,
                  { color: warning ? colors.error : colors.textSecondary },
                ]}
                testID="comment-box-note"
              >
                {sending ? t('comments.box.checking') : (warning ?? audience)}
              </Text>
              {draft.length > 0 ? (
                <Button
                  title={t('comments.box.send')}
                  disabled={!talk.canSend}
                  onPress={() => void talk.submit()}
                  testID="comment-send"
                />
              ) : null}
            </View>
          </>
        )}
      </Private>
      {agreement ? (
        <AgreementSheet
          version={agreement.version}
          busy={agreement.busy}
          failed={agreement.failed}
          onAgree={() => void agreement.agree()}
          onClose={agreement.close}
        />
      ) : null}
    </>
  );
}

type Translate = ReturnType<typeof useTranslation>['t'];

function problemText(problem: LengthProblem, t: Translate, language: string): string {
  if (problem.kind === 'empty') return t('comments.box.empty');
  return t('comments.box.tooLong', {
    written: problem.written.toLocaleString(language),
    limit: COMMENT_LIMIT.toLocaleString(language),
    over: problem.over.toLocaleString(language),
  });
}

/** The web's screen readers read an alert when it appears; on a phone it has to be said */
function Said({ words, children }: { words: string; children: ReactNode }) {
  useEffect(() => {
    if (Platform.OS !== 'web') announce(words);
  }, [words]);
  return children;
}

function Answer({ answer }: { answer: CommentAnswer }) {
  const { t } = useTranslation();
  if (answer === 'refused') {
    const title = t('comments.answer.refusedTitle');
    const body = t('comments.answer.refusedBody');
    return (
      <Said words={`${title} ${body}`}>
        <MessageCard
          icon="information-circle-outline"
          title={title}
          body={body}
          testID="comment-refused"
        >
          <PageLink
            title={t('comments.communityRules')}
            url={TERMS_URL}
            testID="comment-refused-rules"
          />
        </MessageCard>
      </Said>
    );
  }
  if (answer === 'stopped') {
    return (
      <MessageCard
        icon="information-circle-outline"
        title={t('comments.answer.stoppedTitle')}
        body={t('comments.answer.stoppedBody')}
        takesFocus
        testID="comment-stopped"
      >
        <TextLink
          title={CONTACT}
          onPress={() => void openLink(`mailto:${CONTACT}`)}
          testID="comment-stopped-contact"
        />
      </MessageCard>
    );
  }
  const message = t(`comments.answer.${answer}`);
  return (
    <Said words={message}>
      <FailureLine message={message} />
    </Said>
  );
}

/** Stays beside the box after the message with help was closed, until the person leaves */
function HelpCard() {
  const { t } = useTranslation();
  const { ways, open } = useWaysToGetHelp();
  return (
    <MessageCard
      icon="heart-outline"
      title={t('comments.answer.helpTitle')}
      body={t('comments.answer.helpBody')}
      takesFocus
      testID="comment-helped"
    >
      <LinkRow>
        {ways.map((way) => (
          <TextLink
            key={way.url}
            title={way.title}
            onPress={() => void open(way)}
            testID={`${way.testID}-again`}
          />
        ))}
      </LinkRow>
    </MessageCard>
  );
}

const styles = StyleSheet.create({
  composer: {
    paddingHorizontal: pageSpecs.sidePadding,
    paddingTop: spacing.md,
    gap: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  foot: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  footWithButton: { minHeight: controlSpecs.height },
  footWords: { flex: 1 },
});
