import { StyleSheet, Text, View } from 'react-native';
import { PlanCompleteModal } from '@/components/reading-plans/moments';
import { text, usePalette } from '@/components/reading-plans/ui';
import { usePlanRun } from '@/hooks/reading-plans/use-plan-progress';
import { spacing } from '@/theme/tokens';
import { opens, RUN_ID, useGroup } from '../api';
import { nameList } from '../copy';
import { PersonPicture } from '../people';
import { DayScreen } from './day';

const FACE = 32;

export function CompleteWithFriends() {
  const { colors } = usePalette();
  const run = usePlanRun(RUN_ID).data;
  const others = useGroup().data?.people.filter((p) => !p.you) ?? [];
  const finished = others.filter((p) => p.finished_days.length === run?.durationDays);
  return (
    <DayScreen>
      {run ? (
        <PlanCompleteModal
          run={run}
          badges={[]}
          friends={
            finished.length > 0 ? (
              <View style={styles.friends}>
                {finished.map((person) => (
                  <PersonPicture key={person.id} person={person} size={FACE} />
                ))}
                <Text style={[text.body, styles.words, { color: colors.textPrimary }]}>
                  {`${nameList(finished)} ${finished.length === 1 ? 'has' : 'have'} finished too`}
                </Text>
              </View>
            ) : null
          }
          onReadAnother={opens('plan/page-friends')}
          onSeeCompleted={opens('plan/completed-with-friends')}
          onClose={opens('plan/completed-with-friends')}
        />
      ) : null}
    </DayScreen>
  );
}

const styles = StyleSheet.create({
  friends: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
  },
  words: { flexShrink: 1 },
});
