/**
 * JesusThemeScreen — every event under one theme.
 *
 * Route: /jesus/theme/[slug]   e.g. /jesus/theme/kingdom
 *
 * The other half of verse-mate-web's `JesusListScreen`: where browse-by-kind
 * groups into topics, a theme is a flat list off `GET /jesus/events?theme=`.
 * Reached from the hub's Explore-by-Topic chips and from an event's own theme
 * pills, which is the route that was missing entirely from the first port.
 */
import { Stack, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { JesusChrome } from '@/components/jesus/JesusChrome';
import { EventRow, JesusPlaceholder, queryPhase } from '@/components/jesus/JesusParts';
import { useTheme } from '@/contexts/ThemeContext';
import { useJesusEvents, useJesusOverview } from '@/hooks/jesus';
import { useJesusEventList } from '@/hooks/jesus/use-event-list';
import { usePageMargin } from '@/hooks/use-page-margin';
import { fontSizes, type getColors, lineHeights, spacing, typography } from '@/theme/tokens';

type Colors = ReturnType<typeof getColors>;

export default function JesusThemeScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { colors } = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const pageMargin = usePageMargin();
  const styles = useMemo(() => createStyles(colors, pageMargin), [colors, pageMargin]);

  const list = useJesusEvents({ theme: slug });
  const phase = queryPhase(list);
  // The name and description live on the overview, not on the list response —
  // the same place web reads them from.
  const overview = useJesusOverview();
  const theme = overview.data?.themes?.find((th) => th.slug === slug);

  const events = useMemo(() => list.data?.events ?? [], [list.data]);
  // An event opened from here steps through this list
  const shown = useMemo(() => events.map((event) => ({ slug: event.slug })), [events]);
  const openEvent = useJesusEventList(shown);
  const total = list.data?.total ?? 0;

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ headerShown: false }} />
      <JesusChrome
        title={theme?.name ?? ''}
        backTestID="jesus-list-back-button"
        titleTestID="jesus-list-title"
      />

      {phase === 'offline' ? (
        <JesusPlaceholder
          message={t('jesus.offline.message', "You're offline — this needs a connection.")}
          testID="jesus-theme-offline"
        />
      ) : phase === 'loading' ? (
        <JesusPlaceholder loading testID="jesus-theme-loading" />
      ) : events.length === 0 ? (
        <JesusPlaceholder
          message={t('jesus.browse.empty', 'Nothing here yet.')}
          testID="jesus-theme-empty"
        />
      ) : (
        <FlatList
          data={events}
          keyExtractor={(e) => e.slug}
          testID="jesus-entry-list"
          contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xxxl }}
          ListHeaderComponent={
            <View>
              {theme?.description ? (
                <Text style={styles.description} testID="jesus-list-description">
                  {theme.description}
                </Text>
              ) : null}
              <Text style={styles.stats}>
                {t('jesus.browse.eventCount', '{{count}} events', { count: total })}
              </Text>
            </View>
          }
          renderItem={({ item }) => <EventRow event={item} onPress={(s) => openEvent(s)} />}
        />
      )}
    </View>
  );
}

function createStyles(colors: Colors, pageMargin: number) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    // A count, not a section name: quiet supporting text in sentence case, as on the list pages
    stats: {
      ...typography.label,
      color: colors.textTertiary,
      paddingHorizontal: pageMargin,
      paddingTop: spacing.md,
      paddingBottom: spacing.sm,
    },
    description: {
      fontSize: fontSizes.body,
      lineHeight: lineHeights.body,
      color: colors.textSecondary,
      paddingHorizontal: pageMargin,
      paddingTop: spacing.sm,
    },
  });
}
