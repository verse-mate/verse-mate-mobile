import { useQueryClient } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyboardAvoidingView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CommentBlock } from '@/components/comments/comment-block';
import { Composer } from '@/components/comments/composer';
import { CommentOptions } from '@/components/comments/options-sheet';
import { type PeopleStep, PeopleSteps } from '@/components/plan-groups/people-steps';
import { Header, LoadError, Loading, text, usePalette } from '@/components/reading-plans/ui';
import { QuoteBlock } from '@/components/ui/QuoteBlock';
import { useDayTalk, usePlanGroup, useSendToDayTalk } from '@/hooks/plan-groups';
import {
  useLeaveGoneRun,
  usePlanDetail,
  usePlanRun,
} from '@/hooks/reading-plans/use-plan-progress';
import { useKeyboardOpened } from '@/hooks/use-keyboard-opened';
import { useLargeText } from '@/hooks/use-large-text';
import { useStayAtEnd } from '@/hooks/use-stay-at-end';
import type { Comment } from '@/lib/comments/comment';
import type { Person } from '@/lib/comments/person';
import type { PlanGroup } from '@/lib/plan-groups/group';
import { dayAsked, meditationOf } from '@/lib/reading-plans/day';
import { planKeys } from '@/lib/reading-plans/query-keys';
import type { PlanDay, Run } from '@/lib/reading-plans/types';
import { fontSizes, lineHeights, pageSpecs, spacing } from '@/theme/tokens';

export default function DayTalkScreen() {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ subscriptionId: string; day?: string }>();
  const subscriptionId = params.subscriptionId ?? '';
  const runQuery = usePlanRun(subscriptionId);
  const run = runQuery.data;
  const gone = useLeaveGoneRun(subscriptionId, runQuery.error);
  const planQuery = usePlanDetail(run?.slug ?? '');
  const groupId = run?.groupId ?? null;
  const group = usePlanGroup(groupId).data;
  const dayNumber = run ? dayAsked(run, params.day) : 0;
  const talkQuery = useDayTalk(groupId, dayNumber, { live: true });
  const day = planQuery.data?.days.find((d) => d.dayNumber === dayNumber);

  const goBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else {
      router.replace({
        pathname: '/plans/run/[subscriptionId]',
        params: { subscriptionId, day: params.day },
      });
    }
  }, [subscriptionId, params.day]);

  const closed =
    !!run && (!groupId || group?.comments === null || talkQuery.error?.code === 'run_not_found');
  useFocusEffect(
    useCallback(() => {
      if (!closed) return;
      void queryClient.invalidateQueries({ queryKey: planKeys.me });
      goBack();
    }, [closed, goBack, queryClient])
  );

  const failed = [runQuery, planQuery, talkQuery].filter(({ isError, data }) => isError && !data);
  const ready = run && groupId && day && talkQuery.data;
  return (
    <View style={[styles.flex, { backgroundColor: colors.backgroundPage }]}>
      <Header title={t('comments.talk.title')} onBack={goBack} />
      {ready && !closed ? (
        <Conversation
          key={`${groupId}-${dayNumber}`}
          run={run}
          groupId={groupId}
          group={group}
          day={day}
          comments={talkQuery.data}
        />
      ) : failed.length > 0 && !gone && !closed ? (
        <LoadError
          what={t('reading_plans.friends.whatComments')}
          onRetry={() => {
            for (const query of failed) void query.refetch();
          }}
        />
      ) : (
        <Loading />
      )}
    </View>
  );
}

function Conversation({
  run,
  groupId,
  group,
  day,
  comments,
}: {
  run: Run;
  groupId: string;
  group: PlanGroup | undefined;
  day: PlanDay;
  comments: Comment[];
}) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const insets = useSafeAreaInsets();
  const large = useLargeText();
  const queryClient = useQueryClient();
  const [startsAtEnd] = useState(() => comments.some(({ status }) => status !== 'published'));
  const { stayAtEnd, scrolling } = useStayAtEnd(startsAtEnd);
  const talk = useSendToDayTalk(groupId, day.dayNumber, stayAtEnd);
  useKeyboardOpened(() => {
    if (talk.box.current?.isFocused()) stayAtEnd();
  });
  const [chosen, setChosen] = useState<Comment | null>(null);
  const [people, setPeople] = useState<PeopleStep | null>(null);
  const composer = <Composer talk={talk} audience={t('comments.box.audience')} />;
  const isInPlan = ({ id }: Person) => !!group?.people.some((person) => person.id === id);

  return (
    <KeyboardAvoidingView
      behavior="padding"
      // The box already keeps clear of the home bar, which the keyboard covers
      keyboardVerticalOffset={-insets.bottom}
      style={styles.flex}
    >
      <ScrollView
        {...scrolling}
        style={styles.flex}
        contentContainerStyle={styles.whole}
        keyboardShouldPersistTaps="handled"
        testID="talk"
      >
        <View style={styles.page}>
          <View style={styles.question}>
            <Text style={[text.label, { color: colors.textSecondary }]}>
              {t('comments.talk.day', { day: day.dayNumber, title: day.title })}
            </Text>
            <QuoteBlock fontSize={fontSizes.bodyLarge} lineHeight={lineHeights.bodyLarge}>
              <Text
                accessibilityRole="header"
                style={[styles.questionText, { color: colors.textPrimary }]}
              >
                {meditationOf(day) ?? t('comments.talk.question')}
              </Text>
            </QuoteBlock>
          </View>
          {comments.map((comment) => (
            <CommentBlock
              key={comment.id}
              comment={comment}
              own={talk.own}
              onPerson={({ person }) =>
                isInPlan(person)
                  ? setPeople({ kind: 'people', only: person.id })
                  : setChosen(comment)
              }
              onOptions={setChosen}
            />
          ))}
          {comments.length === 0 ? (
            <Text style={[text.body, { color: colors.textSecondary }]}>
              {t('comments.talk.nobody')}
            </Text>
          ) : null}
        </View>
        {large ? composer : null}
      </ScrollView>
      {large ? null : composer}
      {chosen ? (
        <CommentOptions
          comment={chosen}
          onClose={() => setChosen(null)}
          onChanged={() => void talk.refresh()}
          onBlocked={(person) => {
            void queryClient.invalidateQueries({ queryKey: planKeys.me });
            if (isInPlan(person)) setPeople({ kind: 'blocked', person });
          }}
        />
      ) : null}
      {group ? <PeopleSteps step={people} onStep={setPeople} group={group} run={run} /> : null}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  // With large text the box scrolls too, or it would leave no room above the keyboard
  whole: { flexGrow: 1, justifyContent: 'space-between' },
  page: {
    paddingHorizontal: pageSpecs.sidePadding,
    paddingTop: pageSpecs.topGap,
    paddingBottom: spacing.xxl,
    gap: spacing.xxl,
  },
  question: { gap: spacing.md },
  questionText: { fontSize: fontSizes.bodyLarge, lineHeight: lineHeights.bodyLarge },
});
