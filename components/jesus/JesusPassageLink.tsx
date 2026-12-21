/**
 * Reader bridge — "this passage is part of an event".
 *
 * Sits under a chapter in the reader and offers the Jesus events that touch it.
 * Without something like this the Jesus tab is a destination a reader has to
 * already know about; this is what makes the corpus discoverable from the text
 * they are actually reading, which is the point of having built it.
 *
 * Renders nothing at all when the chapter carries no events — most of the Old
 * Testament — so it costs an absent component rather than an empty heading.
 */
import { router } from 'expo-router';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { uniqueGospels } from '@/components/jesus/JesusParts';
import { Icon } from '@/components/ui/Icon';
import { useTheme } from '@/contexts/ThemeContext';
import { useJesusForPassage } from '@/hooks/jesus';
import {
  fontSizes,
  fontWeights,
  type getColors,
  iconSpecs,
  interaction,
  radii,
  spacing,
  typography,
} from '@/theme/tokens';

type Colors = ReturnType<typeof getColors>;

/** Two fit above the fold on a phone alongside the chapter footer; three does not. */
const MAX_EVENTS = 3;

export function JesusPassageLink({
  bookId,
  chapter,
  verse,
}: {
  bookId: number | undefined;
  chapter: number | undefined;
  verse?: number;
}) {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { data } = useJesusForPassage({ bookId, chapter, verse });

  if (!data?.length) return null;

  // One chapter can hold several events (Mark 5 alone has three). This is a
  // pointer out of the text, not a table of contents, so it shows a couple and
  // leaves the rest to the browse screen rather than pushing the chapter footer
  // off the bottom of a phone.
  const shown = data.slice(0, MAX_EVENTS);
  const hidden = data.length - shown.length;

  return (
    <View style={styles.wrap} testID="jesus-passage-link">
      <Text style={styles.heading}>{t('jesus.passage.heading', 'In the life of Jesus')}</Text>
      {shown.map((event) => (
        <Pressable
          key={event.slug}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          // `from=chapter`: back from the event returns here, to the chapter
          onPress={() =>
            router.push({
              pathname: '/jesus/event/[slug]',
              params: { slug: event.slug, from: 'chapter' },
            })
          }
          testID={`jesus-passage-event-${event.slug}`}
          accessibilityRole="button"
          accessibilityLabel={event.title}
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{event.title}</Text>
            {uniqueGospels(event.gospels).length ? (
              <Text style={styles.gospels}>{uniqueGospels(event.gospels).join(' · ')}</Text>
            ) : null}
          </View>
          <Icon name="chevron-forward" size={iconSpecs.chevronSize} color={colors.textSecondary} />
        </Pressable>
      ))}
      {hidden > 0 ? (
        <Pressable
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          onPress={() => router.push('/jesus')}
          testID="jesus-passage-more"
          accessibilityRole="button"
        >
          <Text style={styles.more}>
            {t('jesus.passage.more', '{{count}} more in this chapter', { count: hidden })}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function createStyles(colors: Colors) {
  return StyleSheet.create({
    wrap: {
      // No side margin of its own: the chapter's page already keeps the page margin, so the box
      // lines up with the text above it (with its own margin on top it sat twice as far in)
      marginTop: spacing.lg,
      // The chapter-nav buttons float over the scroll content (56px, 60px
      // above the progress bar) and fade IN at the bottom — which is exactly
      // where this block comes to rest, so without the clearance the left one
      // sits on its heading. Here rather than on a wrapper in ChapterPage, so
      // the space exists only when the block does: most chapters have no
      // catalogued event and render nothing.
      marginBottom: 56 + 60,
      padding: spacing.md,
      borderRadius: radii.lg,
      backgroundColor: colors.contentBox,
      gap: spacing.xs,
    },
    // A group header over the rows in the box, as `SectionLabel`
    heading: {
      ...typography.label,
      fontWeight: fontWeights.semibold,
      color: colors.textSecondary,
      marginBottom: spacing.xs,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: spacing.sm,
      gap: spacing.sm,
    },
    pressed: { opacity: interaction.pressedOpacity },
    title: { fontSize: fontSizes.body, color: colors.textPrimary },
    more: {
      flex: 1,
      fontSize: fontSizes.bodySmall,
      fontWeight: fontWeights.regular,
      color: colors.goldText,
    },
    gospels: { fontSize: fontSizes.caption, color: colors.textTertiary },
  });
}
