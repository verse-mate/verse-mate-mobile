import { StyleSheet, Text, View } from 'react-native';
import { Section, text, usePalette } from '@/components/reading-plans/ui';
import { Icon } from '@/components/ui/Icon';
import { QuoteBlock } from '@/components/ui/QuoteBlock';
import { Tappable } from '@/components/ui/Tappable';
import {
  controlSpecs,
  fontSizes,
  fontWeights,
  iconSizes,
  iconSpecs,
  lineHeights,
  spacing,
} from '@/theme/tokens';
import { type Comment, go, type Person } from '../api';
import { copy, hasRead, peopleLabel, timeOf } from '../copy';
import { PersonPicture } from '../people';
import { type DayParts, DayScreen } from './day';

const NAME_FACE = 24;
const COMMENT_FACE = 40;

function Names({ group, day }: DayParts) {
  const { colors } = usePalette();
  return (
    <Tappable
      accessibilityRole="button"
      accessibilityLabel={peopleLabel(group.people, day)}
      onPress={() => go('people/list')}
      style={styles.names}
    >
      <View style={styles.nameList}>
        {group.people.map((person) => (
          <View key={person.id} style={styles.name}>
            <PersonPicture person={person} size={NAME_FACE} />
            <Text style={[text.label, { color: colors.textPrimary }]}>{person.first_name}</Text>
            {hasRead(person, day) ? (
              <Icon name="checkmark-circle" size={iconSizes.small} color={colors.goldText} />
            ) : null}
          </View>
        ))}
      </View>
      <Icon name="chevron-forward" size={iconSpecs.chevronSize} color={colors.textSecondary} />
    </Tappable>
  );
}

function CommentBlock({ comment, person }: { comment: Comment; person: Person }) {
  const { colors } = usePalette();
  return (
    <View style={styles.comment}>
      <PersonPicture person={person} size={COMMENT_FACE} />
      <View style={styles.commentWords}>
        <View style={styles.commentHead}>
          <Text
            numberOfLines={1}
            style={[text.label, styles.author, { color: colors.textPrimary }]}
          >
            {person.first_name}
          </Text>
          <Text style={[text.caption, styles.flex, { color: colors.textSecondary }]}>
            {timeOf(comment)}
          </Text>
          <Tappable
            accessibilityRole="button"
            accessibilityLabel={copy.commentOptions(person.first_name)}
            onPress={() => go('talk/comment-menu')}
            style={styles.options}
          >
            <Icon
              name="ellipsis-horizontal"
              size={iconSizes.control}
              color={colors.textSecondary}
            />
          </Tappable>
        </View>
        <Text style={[text.body, { color: colors.textPrimary }]}>{comment.text}</Text>
      </View>
    </View>
  );
}

function Conversation({ group, talk }: DayParts) {
  const { colors } = usePalette();
  return (
    <Section title={copy.talkTitle}>
      <QuoteBlock fontSize={fontSizes.body} lineHeight={lineHeights.body}>
        <Text style={[text.body, { color: colors.textPrimary }]}>{talk.question}</Text>
      </QuoteBlock>
      <View style={styles.comments}>
        {talk.comments.map((comment) => {
          const person = group.people.find((p) => p.id === comment.person_id);
          return person ? (
            <CommentBlock key={comment.id} comment={comment} person={person} />
          ) : null;
        })}
      </View>
      <Tappable
        accessibilityRole="button"
        accessibilityLabel={copy.writeComment}
        onPress={() => go('talk/writing')}
        style={[styles.box, { backgroundColor: colors.card, borderColor: colors.control }]}
      >
        <Text style={[text.body, { color: colors.textSecondary }]}>{copy.writeComment}</Text>
      </Tappable>
      <Text style={[text.caption, { color: colors.textSecondary }]}>{copy.audience}</Text>
    </Section>
  );
}

export const OptionOpen = () => (
  <DayScreen
    underTitle={(parts) => <Names {...parts} />}
    afterPassages={(parts) => <Conversation {...parts} />}
  />
);

const styles = StyleSheet.create({
  flex: { flex: 1 },
  names: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44 },
  nameList: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: spacing.lg,
    rowGap: spacing.sm,
  },
  name: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  comments: { gap: spacing.lg, paddingTop: spacing.sm },
  comment: { flexDirection: 'row', gap: spacing.md },
  commentWords: { flex: 1 },
  commentHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  author: { fontWeight: fontWeights.semibold, flexShrink: 1 },
  options: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: -spacing.md,
  },
  box: {
    minHeight: controlSpecs.height,
    borderRadius: controlSpecs.radius,
    borderWidth: 1,
    paddingHorizontal: spacing.lg,
    justifyContent: 'center',
  },
});
