import { StyleSheet, Text, View } from 'react-native';
import { Card, Chevron, RowCard, Section, text, usePalette } from '@/components/reading-plans/ui';
import { QuoteBlock } from '@/components/ui/QuoteBlock';
import { fontSizes, lineHeights, spacing } from '@/theme/tokens';
import { go, type Person } from '../api';
import { copy, hasRead } from '../copy';
import { PersonPicture } from '../people';
import { type DayParts, DayScreen } from './day';

const FACE = 40;

function PersonRow({ person, talk, day }: DayParts & { person: Person }) {
  const { colors } = usePalette();
  const own = talk.comments.filter((c) => c.person_id === person.id);
  const latest = own[own.length - 1];
  const read = hasRead(person, day);
  const state = read ? copy.finished : copy.notYet;
  const line = latest?.text ?? (person.you ? copy.writeComment : null);
  return (
    <RowCard
      label={`${person.first_name}, ${state}. ${line ?? ''}`}
      onPress={() => go(latest ? 'talk/comments' : person.you ? 'talk/writing' : 'people/list')}
    >
      <PersonPicture person={person} size={FACE} ticked={read} ring={colors.card} />
      <View style={styles.words}>
        <View style={styles.nameLine}>
          <Text
            numberOfLines={1}
            style={[text.rowTitle, styles.flex, { color: colors.textPrimary }]}
          >
            {person.first_name}
          </Text>
          <Text style={[text.caption, { color: colors.textSecondary }]}>{state}</Text>
        </View>
        {line ? (
          <Text
            numberOfLines={2}
            style={[text.label, { color: latest ? colors.textSecondary : colors.goldText }]}
          >
            {line}
          </Text>
        ) : null}
      </View>
    </RowCard>
  );
}

function Together(parts: DayParts) {
  const { colors } = usePalette();
  const { group, talk } = parts;
  return (
    <Section title={copy.talkTitle}>
      <QuoteBlock fontSize={fontSizes.body} lineHeight={lineHeights.body} style={styles.question}>
        <Text style={[text.body, { color: colors.textPrimary }]}>{talk.question}</Text>
      </QuoteBlock>
      <Card>
        {group.people.map((person) => (
          <PersonRow key={person.id} person={person} {...parts} />
        ))}
        <RowCard
          last
          label={copy.seeComments(talk.comments.length)}
          onPress={() => go('talk/comments')}
        >
          <Text style={[text.rowTitle, styles.flex, { color: colors.textPrimary }]}>
            {copy.seeComments(talk.comments.length)}
          </Text>
          <Chevron />
        </RowCard>
      </Card>
    </Section>
  );
}

export const OptionPeople = () => <DayScreen afterPassages={(parts) => <Together {...parts} />} />;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  question: { marginBottom: spacing.xs },
  words: { flex: 1, paddingVertical: spacing.md, gap: spacing.xs },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});
