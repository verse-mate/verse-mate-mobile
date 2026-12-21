/**
 * JesusEntryScreen — one facet on its own.
 *
 * Route: /jesus/entry/[slug]
 *
 * What a search result from the selector's Jesus tab opens. An entry is a
 * single saying or deed rather than a whole scene, so it shows the saying, what
 * it means, where it is, and a way into the event that contains it.
 */
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { JesusChrome } from '@/components/jesus/JesusChrome';
import {
  JesusPill,
  JesusPlaceholder,
  PassageTag,
  queryPhase,
  SectionHeading,
} from '@/components/jesus/JesusParts';
import { QuoteBlock } from '@/components/ui/QuoteBlock';
import { useTheme } from '@/contexts/ThemeContext';
import { useJesusEntry } from '@/hooks/jesus';
import { usePageMargin } from '@/hooks/use-page-margin';
import {
  fontSizes,
  fontWeights,
  type getColors,
  lineHeights,
  spacing,
  typography,
} from '@/theme/tokens';

type Colors = ReturnType<typeof getColors>;

export default function JesusEntryScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { colors } = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const pageMargin = usePageMargin();
  const styles = useMemo(() => createStyles(colors, pageMargin), [colors, pageMargin]);

  const query = useJesusEntry(slug);
  // The entry itself; the response wraps it with its passages and related.
  const data = query.data?.entry;
  const phase = queryPhase(query);

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ headerShown: false }} />
      <JesusChrome
        title={data?.kind_label ?? ''}
        backTestID="jesus-entry-back-button"
        titleTestID="jesus-entry-title"
      />

      {phase === 'offline' ? (
        <JesusPlaceholder
          message={t('jesus.offline.message', "You're offline — this needs a connection.")}
          testID="jesus-entry-offline"
        />
      ) : phase === 'loading' ? (
        <JesusPlaceholder loading testID="jesus-entry-loading" />
      ) : !data ? (
        <JesusPlaceholder
          message={t('jesus.entry.missing', "That entry doesn't exist.")}
          testID="jesus-entry-missing"
        />
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xxxl }}
          testID="jesus-entry-body"
        >
          {data.period_name ? <Text style={styles.period}>{data.period_name}</Text> : null}
          {data.quote ? (
            <>
              <QuoteBlock
                fontSize={fontSizes.heading1}
                lineHeight={lineHeights.heading1}
                style={styles.quoteBlock}
              >
                <Text style={styles.quote}>
                  {t('jesus.event.quoted', '“{{text}}”', { text: data.quote })}
                </Text>
              </QuoteBlock>
              {data.quote_reference ? (
                <Text style={styles.reference}>{data.quote_reference}</Text>
              ) : null}
            </>
          ) : (
            <Text style={styles.title}>{data.title}</Text>
          )}

          {data.summary ? <Text style={styles.summary}>{data.summary}</Text> : null}

          {data.references?.length ? (
            <>
              <SectionHeading title={t('jesus.entry.references', 'Where it is')} />
              <View style={styles.pillRow}>
                {data.references.map((ref) => (
                  <PassageTag
                    key={ref.display}
                    label={ref.display}
                    onPress={() => router.push(`/bible/${ref.book_id}/${ref.chapter}`)}
                    testID={`jesus-entry-reference-${ref.display}`}
                  />
                ))}
              </View>
            </>
          ) : null}

          {data.themes?.length ? (
            <>
              <SectionHeading title={t('jesus.event.themes', 'Themes')} />
              <View style={styles.pillRow}>
                {data.themes.map((theme) => (
                  <JesusPill
                    key={theme.slug}
                    label={theme.name}
                    onPress={() => router.push(`/jesus/theme/${theme.slug}`)}
                    testID={`jesus-entry-theme-${theme.slug}`}
                  />
                ))}
              </View>
            </>
          ) : null}
        </ScrollView>
      )}
    </View>
  );
}

function createStyles(colors: Colors, pageMargin: number) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    period: {
      paddingHorizontal: pageMargin,
      paddingTop: spacing.lg,
      ...typography.label,
      color: colors.textSecondary,
    },
    title: {
      paddingHorizontal: pageMargin,
      paddingTop: spacing.xs,
      fontSize: fontSizes.heading1,
      fontWeight: fontWeights.semibold,
      lineHeight: lineHeights.heading1,
      color: colors.textPrimary,
    },
    // The saying itself, shown once: the app's quote (straight gold rule, upright text) at title size
    quoteBlock: { marginHorizontal: pageMargin, marginTop: spacing.sm },
    quote: {
      fontSize: fontSizes.heading1,
      lineHeight: lineHeights.heading1,
      fontWeight: fontWeights.semibold,
      color: colors.textPrimary,
    },
    reference: {
      fontSize: fontSizes.caption,
      color: colors.textTertiary,
      marginTop: spacing.sm,
      paddingHorizontal: pageMargin,
    },
    summary: {
      paddingHorizontal: pageMargin,
      paddingTop: spacing.md,
      fontSize: fontSizes.bodySmall,
      lineHeight: lineHeights.bodySmall,
      color: colors.textSecondary,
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
