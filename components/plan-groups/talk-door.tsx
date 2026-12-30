/** The way into a day's conversation, on the plan day: its question, who wrote and how much */

import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { PersonPicture } from '@/components/comments/person-picture';
import { Card, Chevron, Section, text, usePalette } from '@/components/reading-plans/ui';
import { Private } from '@/components/ui/Private';
import { QuoteBlock } from '@/components/ui/QuoteBlock';
import { Tappable } from '@/components/ui/Tappable';
import type { Comment } from '@/lib/comments/comment';
import type { Person } from '@/lib/comments/person';
import { fontSizes, lineHeights, pageSpecs, spacing } from '@/theme/tokens';

const FACE = 24;
const MOST_FACES = 5;

const writersOf = (comments: Comment[]): Person[] =>
  [...new Map(comments.map(({ person }) => [person.id, person])).values()].slice(0, MOST_FACES);

export function TalkDoor({
  question,
  count,
  comments,
  onPress,
}: {
  question: string;
  count: number;
  /** Missing while they load, and when they could not be: the way in works without the faces */
  comments: Comment[] | undefined;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const title = t('comments.talk.title');
  const howMany = count > 0 ? t('comments.talk.count', { count }) : t('comments.talk.none');
  const writers = writersOf(comments ?? []);
  return (
    <Section title={title}>
      <Tappable
        accessibilityRole="button"
        accessibilityLabel={`${title}. ${question} ${howMany}`}
        onPress={onPress}
        testID="plan-talk"
      >
        <Card style={styles.door}>
          <QuoteBlock fontSize={fontSizes.body} lineHeight={lineHeights.body}>
            <Text style={[text.body, { color: colors.textPrimary }]}>{question}</Text>
          </QuoteBlock>
          <View style={[styles.foot, count > 0 ? styles.withFaces : null]}>
            {writers.length > 0 ? (
              <Private style={styles.writers}>
                {writers.map((person) => (
                  <PersonPicture key={person.id} person={person} size={FACE} />
                ))}
              </Private>
            ) : null}
            <Text style={[text.label, styles.howMany, { color: colors.textSecondary }]}>
              {howMany}
            </Text>
            <Chevron />
          </View>
        </Card>
      </Tappable>
    </Section>
  );
}

const styles = StyleSheet.create({
  door: { padding: pageSpecs.boxPadding, gap: spacing.lg },
  foot: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  withFaces: { minHeight: FACE },
  writers: { flexDirection: 'row', gap: spacing.xs },
  howMany: { flex: 1 },
});
