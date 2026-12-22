/**
 * JesusBrowseScreen: one kind, grouped by topic. Parables are the exception:
 * one flat list in the order of His life, since the parables menu is already nested.
 *
 * Route: /jesus/browse/[type]   e.g. /jesus/browse/parables
 *
 * Mirrors verse-mate-web's `JesusListScreen` in `kind` mode, which renders
 * `GET /jesus/events/browse/:type` through `JesusTopicBrowse`: an intro, a
 * stats line, topic chips, then one section per topic carrying the sayings
 * themselves — not just a list of event titles.
 *
 * The chips jump to their section rather than filtering, as they do on web. A
 * SectionList is what makes that work on a phone: `scrollToLocation` needs the
 * list to own the sections, so the whole screen is the list rather than a
 * ScrollView with a list inside it.
 */
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, SectionList, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { JesusChrome } from '@/components/jesus/JesusChrome';
import { EventRow, JesusPill, JesusPlaceholder, queryPhase } from '@/components/jesus/JesusParts';
import { Icon } from '@/components/ui/Icon';
import { useTheme } from '@/contexts/ThemeContext';
import { useJesusBrowse, useJesusContentLanguage, useJesusEvents } from '@/hooks/jesus';
import { useJesusEventList } from '@/hooks/jesus/use-event-list';
import { usePageMargin } from '@/hooks/use-page-margin';
import { categoryStats, topicCount, topicGospels } from '@/lib/jesus/browse-copy';
import {
  fontSizes,
  type getColors,
  iconSpecs,
  interaction,
  lineHeights,
  pageSpecs,
  spacing,
  typography,
} from '@/theme/tokens';
import type { JesusEventCard, JesusTopicGroup } from '@/types/jesus';

type Colors = ReturnType<typeof getColors>;

// Events only. The "What He says here" panel is gone — see the sections memo.
type Row = { kind: 'event'; event: JesusEventCard };

const UNGROUPED_TYPES = new Set(['PARABLE']);
const MAX_EVENTS_PAGE = 200;

function eventsInLifeOrder(topics: JesusTopicGroup[], lifeOrder: string[]): JesusEventCard[] {
  const bySlug = new Map<string, JesusEventCard>();
  for (const topic of topics) {
    for (const event of topic.events ?? []) {
      if (!bySlug.has(event.slug)) bySlug.set(event.slug, event);
    }
  }
  const rank = new Map(lifeOrder.map((slug, i) => [slug, i]));
  return [...bySlug.values()].sort(
    (a, b) =>
      (rank.get(a.slug) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b.slug) ?? Number.MAX_SAFE_INTEGER)
  );
}

export default function JesusBrowseScreen() {
  const { type } = useLocalSearchParams<{ type: string }>();
  const { colors } = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const pageMargin = usePageMargin();
  const styles = useMemo(() => createStyles(colors, pageMargin), [colors, pageMargin]);
  const listRef = useRef<SectionList<Row>>(null);

  const browse = useJesusBrowse(type);
  const contentLanguage = useJesusContentLanguage();
  const { data } = browse;
  const ungrouped = UNGROUPED_TYPES.has(data?.type?.type ?? '');
  const lifeOrdered = useJesusEvents({
    type: ungrouped ? data?.type?.type : undefined,
    limit: Math.min(Math.max(data?.total_events ?? 0, 50), MAX_EVENTS_PAGE),
  });
  const browsePhase = queryPhase(browse);
  const phase =
    browsePhase === 'ready' &&
    ungrouped &&
    lifeOrdered.isPending &&
    lifeOrdered.fetchStatus === 'fetching'
      ? 'loading'
      : browsePhase;

  // A topic leads with the sayings it is built from, then the remaining events
  // that carry no quoted point of their own — that ordering is what makes the
  // screen read as "what this set is about" rather than as a directory.
  const sections = useMemo(() => {
    /*
     * Events only.
     *
     * This used to lead each topic with a "What He says here" panel quoting
     * the sayings, then list the events under it. Web dropped that panel
     * (#300) — it quoted the same material the cards below already carry, so
     * the reader met every saying twice a few hundred pixels apart. The topic
     * now goes description -> examples, which is what the web screen does and
     * what "copy the web version" asks for.
     */
    if (ungrouped) {
      const events = eventsInLifeOrder(
        data?.topics ?? [],
        (lifeOrdered.data?.events ?? []).map((event) => event.slug)
      );
      if (events.length === 0) return [];
      return [
        {
          key: 'all',
          topic: null,
          data: events.map((event) => ({ kind: 'event' as const, event })),
        },
      ];
    }
    return (data?.topics ?? []).map((topic) => ({
      key: topic.slug ?? 'other',
      topic: topic as JesusTopicGroup | null,
      data: (topic.events ?? []).map((event) => ({ kind: 'event' as const, event })),
    }));
  }, [data, ungrouped, lifeOrdered.data]);

  // The events in the order the page shows them: an event opened from here steps through them.
  // `starts` is where each topic begins in that order, since one event can sit under two topics.
  const { shown, starts } = useMemo(() => {
    const shown: { slug: string }[] = [];
    const starts = new Map<unknown, number>();
    for (const section of sections) {
      starts.set(section, shown.length);
      for (const row of section.data) shown.push({ slug: row.event.slug });
    }
    return { shown, starts };
  }, [sections]);
  const openEvent = useJesusEventList(shown);

  /**
   * The section a chip asked for, kept so a failed jump can be retried once the
   * list has rendered far enough to know where that section is.
   */
  const pendingJump = useRef<number | null>(null);
  const jumpTo = (index: number) => {
    pendingJump.current = index;
    listRef.current?.scrollToLocation({
      sectionIndex: index,
      itemIndex: 0,
      viewPosition: 0,
      animated: true,
    });
  };

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ headerShown: false }} />
      <JesusChrome
        title={data?.type?.label ?? ''}
        backTestID="jesus-list-back-button"
        titleTestID="jesus-list-title"
      />

      {phase === 'offline' ? (
        <JesusPlaceholder
          message={t('jesus.offline.message', "You're offline — this needs a connection.")}
          testID="jesus-browse-offline"
        />
      ) : phase === 'loading' ? (
        <JesusPlaceholder loading testID="jesus-browse-loading" />
      ) : sections.length === 0 ? (
        <JesusPlaceholder
          message={t('jesus.browse.empty', 'Nothing here yet.')}
          testID="jesus-browse-empty"
        />
      ) : (
        <SectionList
          ref={listRef}
          sections={sections}
          keyExtractor={(row, i) => `e-${row.event.slug}-${i}`}
          stickySectionHeadersEnabled={false}
          testID="jesus-topic-list"
          contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xxxl }}
          // scrollToLocation needs a height estimate for sections it has not
          // measured; without it a chip jump to a far topic lands short.
          /*
            A jump to a section the list has not rendered yet fails, because
            rows have no fixed height to compute an offset from. The fix is to
            scroll by the list's own estimate so those rows render, then retry
            the ORIGINAL section.

            The previous handler passed `index` straight back as sectionIndex —
            but this callback's index is the FLATTENED row index (headers and
            items counted together), not a section. So a far chip retried a
            section that did not exist, and the tap did nothing: a plausible
            source of "some of these are not clickable" on a phone that had not
            laid the far topics out yet.
          */
          onScrollToIndexFailed={({ index, averageItemLength }) => {
            listRef.current
              ?.getScrollResponder()
              ?.scrollTo({ y: index * averageItemLength, animated: false });
            const section = pendingJump.current;
            if (section == null) return;
            setTimeout(() => {
              listRef.current?.scrollToLocation({
                sectionIndex: section,
                itemIndex: 0,
                viewPosition: 0,
                animated: true,
              });
            }, 60);
          }}
          ListHeaderComponent={
            <View>
              {data?.type?.intro ? (
                <Text style={styles.intro} testID="jesus-category-intro">
                  {data.type.intro}
                </Text>
              ) : null}
              {data ? (
                <Text
                  style={[styles.stats, !data.type?.intro && styles.statsFirst]}
                  testID="jesus-category-stats"
                >
                  {categoryStats(ungrouped ? { ...data, topics: [] } : data, t, contentLanguage)}
                </Text>
              ) : null}
              {sections.length > 1 ? (
                <View style={styles.pillRow} testID="jesus-topic-nav">
                  {sections.map((s, i) =>
                    s.topic ? (
                      <JesusPill
                        key={s.key}
                        label={s.topic.name}
                        count={s.topic.facet_count || s.topic.event_count}
                        onPress={() => jumpTo(i)}
                        testID={`jesus-topic-chip-${s.key}`}
                      />
                    ) : null
                  )}
                </View>
              ) : null}
            </View>
          }
          renderSectionHeader={({ section: { topic, key } }) =>
            topic ? (
              /*
              The topic heading opens that theme's own page.

              It was plain text styled as the most prominent thing in each
              section — a large title, a count, a description — so it read as
              the thing to tap, and tapping it did nothing. Reported on build
              116 as "some of these are not clickable". Every topic slug is a
              theme slug (the event screen's theme pills route to the same
              pages), so the heading goes where the pill would. The catch-all
              group for events carrying no theme has a null slug and stays
              plain text: there is no page to open.
            */
              <Pressable
                disabled={!topic.slug}
                onPress={() => topic.slug && router.push(`/jesus/theme/${topic.slug}`)}
                style={({ pressed }) => [styles.topicHeader, pressed && styles.pressed]}
                accessibilityRole={topic.slug ? 'link' : undefined}
                testID={`jesus-topic-section-${key}`}
              >
                <View style={styles.topicTitleRow}>
                  <Text style={styles.topicName} testID={`jesus-topic-name-${key}`}>
                    {topic.name}
                  </Text>
                  <View style={styles.topicMeta}>
                    <Text style={styles.topicCount}>
                      {topicCount(topic, data?.type?.singular, data?.type?.plural, contentLanguage)}
                    </Text>
                    {topic.slug ? (
                      <Icon
                        name="chevron-forward"
                        size={iconSpecs.chevronSize}
                        color={colors.textSecondary}
                      />
                    ) : null}
                  </View>
                </View>
                {/* The brief says what He addresses HERE; the theme's blurb says
                  what the theme is. Where a brief exists it replaces the blurb
                  rather than stacking on it — two descriptions under one
                  heading is one more than the reader will read. Same rule as
                  web's JesusTopicSection. */}
                {topic.brief ? (
                  <Text style={styles.topicBrief} testID={`jesus-topic-brief-${key}`}>
                    {topic.brief}
                  </Text>
                ) : topic.description ? (
                  <Text style={styles.topicDescription}>{topic.description}</Text>
                ) : null}
                {topicGospels(topic) ? (
                  <Text style={styles.topicGospels}>{topicGospels(topic)}</Text>
                ) : null}
              </Pressable>
            ) : null
          }
          renderItem={({ item, index, section }) => {
            const start = starts.get(section);
            return (
              <EventRow
                event={item.event}
                onPress={(slug) => openEvent(slug, start === undefined ? undefined : start + index)}
              />
            );
          }}
          ListFooterComponent={
            data?.truncated ? (
              <Text style={styles.truncated} testID="jesus-topic-truncated">
                {t(
                  'jesus.browse.truncated',
                  'Showing the first {{count}} — this category is larger than one page.',
                  {
                    count: data.total_events,
                  }
                )}
              </Text>
            ) : undefined
          }
        />
      )}
    </View>
  );
}

function createStyles(colors: Colors, pageMargin: number) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    intro: {
      fontSize: fontSizes.body,
      lineHeight: lineHeights.body,
      color: colors.textSecondary,
      paddingHorizontal: pageMargin,
      paddingTop: pageSpecs.topGap,
    },
    // With no intro above it, the stats line is the first thing under the header
    statsFirst: { paddingTop: pageSpecs.topGap },
    // A count, not a section name: quiet supporting text in sentence case, never small capitals
    stats: {
      ...typography.label,
      color: colors.textTertiary,
      paddingHorizontal: pageMargin,
      paddingTop: spacing.md,
    },
    pillRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.sm,
      paddingHorizontal: pageMargin,
      paddingTop: spacing.md,
    },
    pressed: { opacity: interaction.pressedOpacity },
    topicHeader: {
      paddingHorizontal: pageMargin,
      paddingTop: spacing.xl,
      paddingBottom: spacing.sm,
    },
    topicTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    topicName: {
      ...typography.heading,
      color: colors.textPrimary,
    },
    // Count and chevron travel together on the right, so the chevron cannot
    // push the count into the middle of the row.
    topicMeta: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
    topicCount: { fontSize: fontSizes.bodySmall, color: colors.textTertiary },
    topicBrief: {
      fontSize: fontSizes.body,
      lineHeight: lineHeights.body,
      color: colors.textSecondary,
      marginTop: spacing.xs,
    },
    topicDescription: {
      fontSize: fontSizes.bodySmall,
      lineHeight: lineHeights.bodySmall,
      color: colors.textSecondary,
      marginTop: spacing.xs,
    },
    topicGospels: {
      fontSize: fontSizes.caption,
      color: colors.textTertiary,
      marginTop: spacing.xs,
    },
    // One rule per quote, as on web — a single bar spanning the whole card
    // reads as one long blockquote and loses where each saying starts.
    truncated: {
      fontSize: fontSizes.caption,
      fontStyle: 'italic',
      color: colors.textTertiary,
      paddingHorizontal: pageMargin,
      paddingTop: spacing.lg,
    },
  });
}
