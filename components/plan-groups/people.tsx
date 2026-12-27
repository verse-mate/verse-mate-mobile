/**
 * The people who read a plan together: their pictures in a row on the plan day, with a check on
 * those who finished it, and one row each in the list.
 */

import type { Ref } from 'react';
import { useTranslation } from 'react-i18next';
import {
  type HostInstance,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { PersonPicture } from '@/components/comments/person-picture';
import { TextLink } from '@/components/comments/ui';
import { RowWords } from '@/components/reading-plans/rows';
import { Chevron, RowCard, text, usePalette } from '@/components/reading-plans/ui';
import { Icon } from '@/components/ui/Icon';
import { Private } from '@/components/ui/Private';
import { Tappable } from '@/components/ui/Tappable';
import { useLargeText } from '@/hooks/use-large-text';
import { firstNameOf, fullNameOf } from '@/lib/comments/person';
import {
  describePerson,
  factsAbout,
  hasRead,
  type Member,
  nameList,
  whoHasRead,
} from '@/lib/plan-groups/group';
import { iconSizes, lineHeights, radii, spacing } from '@/theme/tokens';

const FACE = 48;
const FACE_COLUMN = 62;
export const LIST_FACE = 40;
const FINISHED_FACE = 32;
const TICK = 18;
const TICK_RING = 2;

export function Face({ person, day, column }: { person: Member; day: number; column?: number }) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  return (
    <View style={[styles.face, column ? { width: column, flexShrink: 0 } : null]}>
      <View>
        <PersonPicture person={person} size={FACE} />
        {hasRead(person, day) ? (
          <View
            style={[
              styles.tick,
              { backgroundColor: colors.gold, borderColor: colors.backgroundPage },
            ]}
            testID={`person-read-${person.id}`}
          >
            <Icon name="checkmark" size={iconSizes.caption} color={colors.onGold} />
          </View>
        ) : null}
      </View>
      <Text numberOfLines={1} style={[text.caption, { color: colors.textSecondary }]}>
        {firstNameOf(person, t)}
      </Text>
    </View>
  );
}

/** One stop for a screen reader. With large text it scrolls sideways instead of cutting names */
export function PeopleRow({
  people,
  day,
  onPress,
}: {
  people: Member[];
  day: number;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const { fontScale } = useWindowDimensions();
  const column = useLargeText() ? FACE_COLUMN * fontScale : undefined;
  const row = (
    <Tappable
      accessibilityRole="button"
      accessibilityLabel={whoHasRead(people, day, t)}
      onPress={onPress}
      style={styles.faces}
      testID="plan-people"
    >
      {people.map((person) => (
        <Face key={person.id} person={person} day={day} column={column} />
      ))}
      <View style={styles.more}>
        <Chevron />
      </View>
    </Tappable>
  );
  return (
    <Private>
      {column ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.wholeWidth}
          testID="plan-people-scroll"
        >
          {row}
        </ScrollView>
      ) : (
        row
      )}
    </Private>
  );
}

/** The host alone in a plan opened to friends, with the invitation at hand while it works */
export function NobodyYet({
  person,
  day,
  onInvite,
}: {
  person: Member;
  day: number;
  onInvite?: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  return (
    <Private style={styles.faces}>
      <Face person={person} day={day} />
      <View style={styles.waiting}>
        <Text style={[text.label, { color: colors.textPrimary }]}>
          {t('reading_plans.friends.nobodyJoined')}
        </Text>
        {onInvite ? (
          <TextLink
            title={t('reading_plans.friends.inviteAgain')}
            onPress={onInvite}
            testID="plan-invite-again"
          />
        ) : null}
      </View>
    </Private>
  );
}

/** The place of the row while it loads, so the day does not jump when it arrives */
export const PeopleSpace = () => <View style={styles.space} testID="plan-people-loading" />;

/** The day can be read without them, so they get a line and not the whole screen */
export function PeopleFailure({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  return (
    <View style={styles.failure}>
      <Text style={[text.label, { color: colors.textSecondary }]}>
        {t('reading_plans.friends.peopleFailed')}
      </Text>
      <TextLink
        title={t('reading_plans.common.retry')}
        onPress={onRetry}
        testID="plan-people-retry"
      />
    </View>
  );
}

/** Who else has finished, on the plan's last dialog */
export function FinishedToo({ people }: { people: Member[] }) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  if (people.length === 0) return null;
  return (
    <Private style={styles.finished}>
      {people.map((person) => (
        <PersonPicture key={person.id} person={person} size={FINISHED_FACE} />
      ))}
      <Text style={[text.body, styles.finishedWords, { color: colors.textPrimary }]}>
        {t('reading_plans.friends.alsoFinished', {
          count: people.length,
          names: nameList(people, t),
        })}
      </Text>
    </Private>
  );
}

/** A person in the list: the reader's own row says who they are and opens nothing */
export function PersonRow({
  person,
  inCard = false,
  last,
  ref,
  onPress,
}: {
  person: Member;
  inCard?: boolean;
  last?: boolean;
  ref?: Ref<HostInstance>;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  return (
    <RowCard
      ref={ref}
      bare={!inCard}
      last={last}
      label={describePerson(person, t)}
      onPress={person.you ? undefined : onPress}
      testID={`plan-person-${person.id}`}
    >
      <PersonPicture person={person} size={LIST_FACE} />
      <RowWords title={fullNameOf(person, t)} detail={factsAbout(person, t).join(' · ')} />
      {person.you ? null : <Chevron />}
    </RowCard>
  );
}

const styles = StyleSheet.create({
  faces: {
    flexDirection: 'row',
    flexGrow: 1,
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
  more: { flex: 1, height: FACE, alignItems: 'flex-end', justifyContent: 'center' },
  space: { height: FACE + spacing.sm + lineHeights.caption + spacing.sm },
  failure: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, marginBottom: spacing.sm },
  finished: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
  },
  finishedWords: { flexShrink: 1 },
  wholeWidth: { minWidth: '100%' },
  waiting: {
    flex: 1,
    alignSelf: 'flex-start',
    justifyContent: 'center',
    gap: spacing.xs,
    minHeight: FACE,
  },
  tick: {
    position: 'absolute',
    right: -TICK_RING * 2,
    bottom: -TICK_RING * 2,
    width: TICK + TICK_RING * 2,
    height: TICK + TICK_RING * 2,
    borderRadius: radii.full,
    borderWidth: TICK_RING,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
