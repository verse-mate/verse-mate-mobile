/**
 * JesusCollectionScreen — a curated study.
 *
 * Route: /jesus/study/[slug]
 *
 * A collection's event count can be lower than its member count: two entries in
 * one harmony cluster resolve to a single event. That is the event model
 * working, not members being dropped, so the count shown is the resolved one.
 */
import { Stack, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { JesusChrome } from '@/components/jesus/JesusChrome';
import { EventRow, JesusPlaceholder, queryPhase } from '@/components/jesus/JesusParts';
import { useTheme } from '@/contexts/ThemeContext';
import { useJesusCollection } from '@/hooks/jesus';
import { useJesusEventList } from '@/hooks/jesus/use-event-list';
import { usePageMargin } from '@/hooks/use-page-margin';
import { fontSizes, type getColors, lineHeights, spacing } from '@/theme/tokens';

type Colors = ReturnType<typeof getColors>;

export default function JesusCollectionScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { colors } = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const pageMargin = usePageMargin();
  const styles = useMemo(() => createStyles(colors, pageMargin), [colors, pageMargin]);
  const collection = useJesusCollection(slug);
  const { data } = collection;
  const phase = queryPhase(collection);

  // An event opened from here steps through this study
  const shown = useMemo(
    () => (data?.events ?? []).map((event) => ({ slug: event.slug })),
    [data?.events]
  );
  const openEvent = useJesusEventList(shown);

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ headerShown: false }} />
      <JesusChrome title={data?.collection?.name ?? ''} backTestID="jesus-collection-back" />

      {phase === 'offline' ? (
        <JesusPlaceholder
          message={t('jesus.offline.message', "You're offline — this needs a connection.")}
          testID="jesus-collection-offline"
        />
      ) : phase === 'loading' ? (
        <JesusPlaceholder loading testID="jesus-collection-loading" />
      ) : !data || (data.events?.length ?? 0) === 0 ? (
        <JesusPlaceholder
          message={t('jesus.collection.empty', 'Nothing here yet.')}
          testID="jesus-collection-empty"
        />
      ) : (
        <FlatList
          data={data.events}
          keyExtractor={(item, index) => `${item.slug}-${index}`}
          testID="jesus-collection-list"
          ListHeaderComponent={
            data.collection?.description ? (
              <Text style={styles.description}>{data.collection.description}</Text>
            ) : undefined
          }
          renderItem={({ item }) => <EventRow event={item} onPress={(s) => openEvent(s)} />}
          contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xxxl }}
        />
      )}
    </View>
  );
}

function createStyles(colors: Colors, pageMargin: number) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    description: {
      paddingHorizontal: pageMargin,
      paddingVertical: spacing.md,
      fontSize: fontSizes.body,
      color: colors.textSecondary,
      lineHeight: lineHeights.body,
    },
  });
}
