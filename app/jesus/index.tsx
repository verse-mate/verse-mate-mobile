/**
 * JesusHubScreen — the landing screen of the Jesus tab.
 *
 * Route: /jesus
 *
 * Rendered entirely from `GET /jesus/events/overview`: sections, types, counts,
 * periods, themes and featured studies all come off the wire, so adding a type
 * or renaming a section on the backend reaches this screen without a release.
 * Mirrors verse-mate-web's `JesusHubScreen` — same order, same copy, same
 * affordances.
 *
 * Searching swaps the browse layout for a flat result list, which is the same
 * thing the Bible and Topics searches do, so the interaction is already
 * familiar by the time a reader gets here.
 */
import { router, Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { JesusChrome } from '@/components/jesus/JesusChrome';
import {
  EventRow,
  JesusNavCard,
  JesusPill,
  JesusPlaceholder,
  queryPhase,
  SectionHeading,
} from '@/components/jesus/JesusParts';
import { Icon } from '@/components/ui/Icon';
import { SearchField } from '@/components/ui/SearchField';
import { useTheme } from '@/contexts/ThemeContext';
import { useJesusOverview, useJesusSearch } from '@/hooks/jesus';
import { useJesusEventList } from '@/hooks/jesus/use-event-list';
import { usePageMargin } from '@/hooks/use-page-margin';
import { SERMONS } from '@/lib/jesus/sermons';
import { fontSizes, type getColors, iconSizes, pageSpecs, spacing } from '@/theme/tokens';

type Colors = ReturnType<typeof getColors>;

/** What an event opened from the search results carries: back from it returns to this page */
const FROM_SEARCH = { from: 'search' };

export default function JesusHubScreen() {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const pageMargin = usePageMargin();
  const styles = useMemo(() => createStyles(colors, pageMargin), [colors, pageMargin]);

  const overview = useJesusOverview();
  const { data } = overview;
  const phase = queryPhase(overview);

  const [query, setQuery] = useState('');
  const search = useJesusSearch(query);
  const searching = query.trim().length > 0;

  // The chronological way in is one row per period, so its count is the sum
  // rather than a field of its own.
  const lifeCount = (data?.periods ?? []).reduce((n, p) => n + (p.event_count ?? 0), 0);

  // A kind with nothing behind it is a dead end, so it is not offered — and the
  // empty check uses the same predicate, or a section renders a heading with no
  // rows under it.
  const sections = (data?.sections ?? [])
    .map((s) => ({ ...s, types: (s.types ?? []).filter((ty) => (ty.facet_count ?? 0) > 0) }))
    .filter((s) => s.types.length > 0);

  const hasContent =
    sections.length > 0 || (data?.themes?.length ?? 0) > 0 || (data?.collections?.length ?? 0) > 0;

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ headerShown: false }} />
      <JesusChrome
        title={t('jesus.hub.title', 'Jesus')}
        backTestID="jesus-back-button"
        titleTestID="jesus-screen-title"
      />

      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xxxl }}
        testID="jesus-hub-scroll"
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.tagline} testID="jesus-hub-tagline">
          {t('jesus.hub.intro', 'Explore His life, words, and actions')}
          {data?.total_events ? (
            <Text style={styles.taglineCount}>
              {t('jesus.hub.eventCountSuffix', ' · {{count}} events', {
                count: data.total_events,
              })}
            </Text>
          ) : null}
        </Text>

        <SearchField
          value={query}
          onChangeText={setQuery}
          placeholder={t('jesus.hub.searchPlaceholder', 'Search His words and actions…')}
          style={styles.searchBox}
          testID="jesus-search-input"
          clearTestID="jesus-search-clear"
        />

        {searching ? (
          <SearchResults query={query} search={search} styles={styles} />
        ) : phase === 'loading' ? (
          <JesusPlaceholder loading testID="jesus-hub-loading" />
        ) : phase === 'offline' ? (
          <JesusPlaceholder
            message={t('jesus.offline.message', "You're offline — this needs a connection.")}
            testID="jesus-hub-offline"
          />
        ) : !hasContent ? (
          <JesusPlaceholder
            message={t('jesus.hub.empty', 'Nothing here yet.')}
            testID="jesus-hub-empty"
          />
        ) : (
          <>
            <View style={{ marginTop: spacing.md }}>
              <JesusNavCard
                title={t('jesus.hub.life', 'Follow His Life')}
                blurb={t('jesus.hub.lifeBlurb', 'A chronological journey through His ministry')}
                count={lifeCount}
                emphasis
                icon={
                  <Icon name="calendar-outline" size={iconSizes.control} color={colors.goldText} />
                }
                onPress={() => router.push('/jesus/life')}
                testID="jesus-follow-his-life"
              />
              <JesusNavCard
                title={t('jesus.sermons.title', 'Sermons')}
                blurb={t(
                  'jesus.sermons.hubBlurb',
                  'The Sermon on the Mount and His other great teachings'
                )}
                count={SERMONS.length}
                icon={<Icon name="book-outline" size={iconSizes.control} color={colors.goldText} />}
                onPress={() => router.push('/jesus/sermons')}
                testID="jesus-sermons"
              />
            </View>

            {sections.map((section) => (
              <View key={section.section}>
                {/* No total beside the heading: a number with no word ("689") said nothing, and
                    every card under it carries its own */}
                <SectionHeading
                  title={section.label ?? section.section}
                  testID={`jesus-section-${section.section}`}
                />
                {section.blurb ? <Text style={styles.sectionBlurb}>{section.blurb}</Text> : null}
                {section.types.map((type) => (
                  <JesusNavCard
                    key={type.slug}
                    title={type.label}
                    blurb={type.blurb}
                    count={type.facet_count}
                    onPress={() => router.push(`/jesus/browse/${type.slug}`)}
                    testID={`jesus-kind-${type.slug}`}
                  />
                ))}
              </View>
            ))}

            {(data?.themes?.length ?? 0) > 0 ? (
              <>
                <SectionHeading title={t('jesus.hub.themes', 'Explore by Topic')} />
                <View style={styles.pillRow} testID="jesus-theme-row">
                  {data?.themes.map((theme) => (
                    <JesusPill
                      key={theme.slug}
                      label={theme.name}
                      count={theme.event_count}
                      onPress={() => router.push(`/jesus/theme/${theme.slug}`)}
                      testID={`jesus-theme-${theme.slug}`}
                    />
                  ))}
                </View>
              </>
            ) : null}

            {(data?.collections?.length ?? 0) > 0 ? (
              <>
                <SectionHeading title={t('jesus.hub.studies', 'Popular Studies')} />
                <View testID="jesus-studies-list">
                  {data?.collections.map((c) => (
                    <JesusNavCard
                      key={c.slug}
                      title={c.name}
                      blurb={c.subtitle}
                      count={c.event_count}
                      onPress={() => router.push(`/jesus/study/${c.slug}`)}
                      testID={`jesus-study-${c.slug}`}
                    />
                  ))}
                </View>
              </>
            ) : null}
          </>
        )}
      </ScrollView>
    </View>
  );
}

function SearchResults({
  query,
  search,
  styles,
}: {
  query: string;
  search: ReturnType<typeof useJesusSearch>;
  styles: ReturnType<typeof createStyles>;
}) {
  const { t } = useTranslation();
  const events = useMemo(() => search.data?.events ?? [], [search.data]);
  // An event opened from the results steps through them; back from it still returns to home
  const shown = useMemo(() => events.map((event) => ({ slug: event.slug })), [events]);
  const openEvent = useJesusEventList(shown, FROM_SEARCH);

  if (search.isPending) return <JesusPlaceholder loading testID="jesus-search-loading" />;
  if (events.length === 0) {
    return (
      <JesusPlaceholder
        message={t('jesus.hub.noResults', 'Nothing matches “{{query}}”', { query: query.trim() })}
        testID="jesus-search-empty"
      />
    );
  }

  return (
    <>
      <SectionHeading title={t('jesus.hub.results', 'Results')} count={events.length} />
      <View testID="jesus-search-results">
        {events.map((event) => (
          <EventRow key={event.slug} event={event} onPress={(slug) => openEvent(slug)} />
        ))}
      </View>
      <Text style={styles.sectionBlurb} />
    </>
  );
}

function createStyles(colors: Colors, pageMargin: number) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    tagline: {
      fontSize: fontSizes.body,
      color: colors.textSecondary,
      paddingHorizontal: pageMargin,
      paddingTop: pageSpecs.topGap,
    },
    taglineCount: { color: colors.textTertiary },
    // Where the search field sits; the field itself is `SearchField`
    searchBox: {
      marginHorizontal: pageMargin,
      marginTop: spacing.md,
    },
    sectionBlurb: {
      fontSize: fontSizes.bodySmall,
      color: colors.textTertiary,
      paddingHorizontal: pageMargin,
      marginBottom: spacing.sm,
    },
    pillRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.sm,
      paddingHorizontal: pageMargin,
      marginBottom: spacing.sm,
    },
  });
}
