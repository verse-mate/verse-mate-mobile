import { StyleSheet, Text, View } from 'react-native';
import { Card, Chevron, Section, text, usePalette } from '@/components/reading-plans/ui';
import { QuoteBlock } from '@/components/ui/QuoteBlock';
import { Tappable } from '@/components/ui/Tappable';
import { fontSizes, lineHeights, pageSpecs, spacing } from '@/theme/tokens';
import { go } from '../api';
import { copy, hasRead, peopleLabel } from '../copy';
import { PersonPicture } from '../people';
import { type DayParts, DayScreen } from './day';

const FACE = 48;
const FACE_COLUMN = 64;
const WRITER = 24;

function Faces({ group, day }: DayParts) {
  const { colors } = usePalette();
  return (
    <Tappable
      accessibilityRole="button"
      accessibilityLabel={peopleLabel(group.people, day)}
      onPress={() => go('people/list')}
      style={styles.faces}
    >
      {group.people.map((person) => (
        <View key={person.id} style={styles.face}>
          <PersonPicture person={person} size={FACE} ticked={hasRead(person, day)} />
          <Text numberOfLines={1} style={[text.caption, { color: colors.textSecondary }]}>
            {person.first_name}
          </Text>
        </View>
      ))}
    </Tappable>
  );
}

function TalkDoor({ group, talk }: DayParts) {
  const { colors } = usePalette();
  const writers = group.people.filter((p) => talk.comments.some((c) => c.person_id === p.id));
  return (
    <Section title={copy.talkTitle}>
      <Tappable
        accessibilityRole="button"
        accessibilityLabel={`${copy.talkTitle}. ${talk.question} ${copy.comments(talk.comments.length)}`}
        onPress={() => go('talk/comments')}
      >
        <Card style={styles.door}>
          <QuoteBlock fontSize={fontSizes.body} lineHeight={lineHeights.body}>
            <Text style={[text.body, { color: colors.textPrimary }]}>{talk.question}</Text>
          </QuoteBlock>
          <View style={styles.doorFoot}>
            <View style={styles.writers}>
              {writers.map((person) => (
                <PersonPicture key={person.id} person={person} size={WRITER} />
              ))}
            </View>
            <Text style={[text.label, styles.flex, { color: colors.textSecondary }]}>
              {copy.comments(talk.comments.length)}
            </Text>
            <Chevron />
          </View>
        </Card>
      </Tappable>
    </Section>
  );
}

export const OptionFaces = () => (
  <DayScreen
    underStrip={(parts) => <Faces {...parts} />}
    afterPassages={(parts) => <TalkDoor {...parts} />}
  />
);

const styles = StyleSheet.create({
  flex: { flex: 1 },
  faces: {
    flexDirection: 'row',
    gap: spacing.sm,
    alignSelf: 'flex-start',
    marginLeft: -(FACE_COLUMN - FACE) / 2,
    marginBottom: spacing.sm,
  },
  face: { width: FACE_COLUMN, alignItems: 'center', gap: spacing.sm },
  door: { padding: pageSpecs.boxPadding, gap: spacing.lg },
  doorFoot: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  writers: { flexDirection: 'row', gap: spacing.xs },
});
