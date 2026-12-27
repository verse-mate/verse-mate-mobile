/**
 * The people who read a plan together: their pictures in a row on the plan day, with a check on
 * those who finished it, and one row each in the list.
 */

import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { PersonPicture } from '@/components/comments/person-picture';
import { RowWords } from '@/components/reading-plans/rows';
import { Chevron, RowCard, text, usePalette } from '@/components/reading-plans/ui';
import { Icon } from '@/components/ui/Icon';
import { Private } from '@/components/ui/Private';
import { Tappable } from '@/components/ui/Tappable';
import { firstNameOf, fullNameOf } from '@/lib/comments/person';
import {
  describePerson,
  factsAbout,
  hasRead,
  type Member,
  whoHasRead,
} from '@/lib/plan-groups/group';
import { iconSizes, radii, spacing } from '@/theme/tokens';

const FACE = 48;
const FACE_COLUMN = 62;
const LIST_FACE = 40;
const TICK = 18;
const TICK_RING = 2;
const LARGE_TEXT = 1.35;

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
  const column = fontScale > LARGE_TEXT ? FACE_COLUMN * fontScale : undefined;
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

/** A person in the list: the reader's own row says who they are and opens nothing */
export function PersonRow({ person, onPress }: { person: Member; onPress: () => void }) {
  const { t } = useTranslation();
  return (
    <RowCard
      bare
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
  wholeWidth: { minWidth: '100%' },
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
