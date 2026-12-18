/**
 * NameDetailScreen
 *
 * Full detail view for a single divine name. Shows the name's original-script
 * form, transliteration, language, meaning, testament badge, and a paginated
 * list of every verse where it appears. Tapping a verse row opens the Bible
 * reader at that verse in the user's preferred Bible version.
 *
 * Route: /names-of-god/[nameId]
 * Example: /names-of-god/yahweh
 */

import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '@/components/ui/Icon';
import { PageHeader } from '@/components/ui/PageHeader';
import { Tappable } from '@/components/ui/Tappable';
import { useTheme } from '@/contexts/ThemeContext';
import { useVerseTexts } from '@/hooks/names-of-god/use-verse-texts';
import { useBibleVersion } from '@/hooks/use-bible-version';
import { getNameById } from '@/services/names-of-god-use-case';
import {
  controlSpecs,
  fontSizes,
  fontWeights,
  type getColors,
  iconSpecs,
  interaction,
  lineHeights,
  pageSpecs,
  pillSpecs,
  spacing,
  typography,
} from '@/theme/tokens';
import { type ParsedVerseRef, parseSortVerseRefs } from '@/utils/names-of-god/parse-verse-ref';

const PAGE_SIZE = 30;
const SNIPPET_LENGTH = 80;

export default function NameDetailScreen() {
  const { nameId } = useLocalSearchParams<{ nameId: string }>();
  const { colors } = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const name = useMemo(() => getNameById(nameId ?? ''), [nameId]);
  const sortedRefs = useMemo(() => (name ? parseSortVerseRefs(name.verseRefs) : []), [name]);
  const totalPages = Math.max(1, Math.ceil(sortedRefs.length / PAGE_SIZE));
  const [page, setPage] = useState(0);

  const pageRefs = useMemo(
    () => sortedRefs.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE),
    [sortedRefs, page]
  );

  const { bibleVersion } = useBibleVersion();
  const verseTexts = useVerseTexts(pageRefs, bibleVersion);

  const handleBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  const handleVersePress = (ref: ParsedVerseRef) => {
    router.push(`/bible/${ref.bookId}/${ref.chapter}?verse=${ref.verse}`);
  };

  if (!name) {
    return (
      <View style={styles.container}>
        <PageHeader title={''} onBack={handleBack} backTestID="name-detail-back" />
        <View style={styles.centeredMessage}>
          <Text style={styles.errorTitle}>{t('names_of_god.error_name_not_found')}</Text>
          <Text style={styles.errorBody}>{t('names_of_god.error_name_not_found_detail')}</Text>
          <Tappable onPress={handleBack} style={styles.backButtonPill}>
            <Text style={styles.backButtonPillText}>{t('names_of_god.go_back')}</Text>
          </Tappable>
        </View>
      </View>
    );
  }

  const testamentLabel = (() => {
    switch (name.testament) {
      case 'OT':
        return t('names_of_god.testament_ot');
      case 'NT':
        return t('names_of_god.testament_nt');
      default:
        return t('names_of_god.testament_both');
    }
  })();

  return (
    <View style={styles.container} testID="name-detail-screen">
      {/* Sticky header */}
      <PageHeader title={name.nameEn} onBack={handleBack} backTestID="name-detail-back" />

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* ── Header block ────────────────────────────────────────────── */}
        <View style={styles.nameBlock} testID="name-detail-header">
          <Text style={styles.nameEn} testID="name-detail-english">
            {name.nameEn}
          </Text>
          <Text style={styles.nameOriginal} testID="name-detail-original">
            {name.nameOriginal}
          </Text>
          <Text style={styles.transliteration} testID="name-detail-transliteration">
            {name.transliteration}
          </Text>
          <View style={styles.badges}>
            <View style={styles.languageBadge}>
              <Text style={styles.languageBadgeText}>{name.language}</Text>
            </View>
            <View style={styles.testamentBadge}>
              <Text style={styles.testamentBadgeText}>{testamentLabel}</Text>
            </View>
          </View>
        </View>

        {/* ── Meaning block ───────────────────────────────────────────── */}
        <View style={styles.meaningBlock} testID="name-detail-meaning">
          <Text style={styles.meaningText}>{name.meaning}</Text>
        </View>

        {/* ── Verse list ──────────────────────────────────────────────── */}
        <View style={styles.verseSection}>
          <Text style={styles.versesHeader}>
            {t('names_of_god.verses_count', { count: sortedRefs.length })}
          </Text>

          {verseTexts.map(({ ref, text, isLoading, hasError }) => (
            <Pressable
              key={ref.raw}
              onPress={() => handleVersePress(ref)}
              style={({ pressed }) => [styles.verseRow, pressed && styles.verseRowPressed]}
              testID={`verse-row-${ref.bookId}-${ref.chapter}-${ref.verse}`}
              accessibilityRole="button"
              accessibilityLabel={`${ref.bookName} ${ref.chapter}:${ref.verse}`}
            >
              <View style={styles.verseBody}>
                <Text style={styles.verseRef}>
                  {ref.bookName} {ref.chapter}:{ref.verse}
                </Text>
                {isLoading ? (
                  <ActivityIndicator
                    size="small"
                    color={colors.goldText}
                    style={styles.verseLoader}
                  />
                ) : hasError ? (
                  <Text style={styles.verseError}>{t('names_of_god.verse_error')}</Text>
                ) : text ? (
                  <Text style={styles.verseSnippet} numberOfLines={2}>
                    {text.length > SNIPPET_LENGTH
                      ? `${text.slice(0, SNIPPET_LENGTH).trimEnd()}…`
                      : text}
                  </Text>
                ) : (
                  <Text style={styles.verseError}>{t('names_of_god.verse_error')}</Text>
                )}
              </View>
              <Icon
                name="chevron-forward"
                size={iconSpecs.chevronSize}
                color={colors.textSecondary}
              />
            </Pressable>
          ))}

          {/* ── Pagination controls ─────────────────────────────────────── */}
          {totalPages > 1 && (
            <View style={styles.paginationRow} testID="name-detail-pagination">
              <Tappable
                accessibilityRole="button"
                onPress={() => setPage((p) => Math.max(0, p - 1))}
                disabled={page === 0}
                style={[styles.pageButton, page === 0 && styles.pageButtonDisabled]}
                accessibilityLabel={t('names_of_god.previous_page')}
                testID="page-prev-button"
              >
                <Icon name="chevron-back" size={iconSpecs.chevronSize} color={colors.textPrimary} />
              </Tappable>

              <Text style={styles.pageLabel}>
                {t('names_of_god.page_label', { current: page + 1, total: totalPages })}
              </Text>

              <Tappable
                accessibilityRole="button"
                onPress={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                disabled={page === totalPages - 1}
                style={[styles.pageButton, page === totalPages - 1 && styles.pageButtonDisabled]}
                accessibilityLabel={t('names_of_god.next_page')}
                testID="page-next-button"
              >
                <Icon
                  name="chevron-forward"
                  size={iconSpecs.chevronSize}
                  color={colors.textPrimary}
                />
              </Tappable>
            </View>
          )}
        </View>

        {/* Bottom safe area padding */}
        <View style={{ height: insets.bottom + spacing.xl }} />
      </ScrollView>
    </View>
  );
}

const createStyles = (colors: ReturnType<typeof getColors>) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    scrollContent: {
      paddingHorizontal: spacing.lg,
    },
    // Name block
    nameBlock: {
      paddingTop: pageSpecs.topGap,
      paddingBottom: spacing.md,
      gap: spacing.xs,
    },
    nameEn: {
      fontSize: fontSizes.heading1,
      fontWeight: fontWeights.semibold,
      color: colors.textPrimary,
    },
    nameOriginal: {
      fontSize: fontSizes.displayMedium,
      color: colors.goldText,
      lineHeight: lineHeights.displayMedium,
    },
    transliteration: {
      fontSize: fontSizes.bodyLarge,
      fontStyle: 'italic',
      color: colors.textSecondary,
    },
    badges: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.sm,
      marginTop: spacing.sm,
    },
    // Gold tag
    languageBadge: {
      backgroundColor: colors.gold,
      height: pillSpecs.tag.height,
      paddingHorizontal: pillSpecs.tag.paddingHorizontal,
      borderRadius: pillSpecs.radius,
      justifyContent: 'center',
    },
    languageBadgeText: {
      fontSize: pillSpecs.tag.labelFontSize,
      fontWeight: pillSpecs.tag.labelFontWeight,
      color: colors.onGold,
    },
    // Quiet tag
    testamentBadge: {
      // On the page itself, so the same grey as the tab track
      backgroundColor: colors.tabTrack,
      height: pillSpecs.tag.height,
      paddingHorizontal: pillSpecs.tag.paddingHorizontal,
      borderRadius: pillSpecs.radius,
      justifyContent: 'center',
    },
    testamentBadgeText: {
      fontSize: pillSpecs.tag.labelFontSize,
      fontWeight: pillSpecs.tag.labelFontWeight,
      color: colors.textSecondary,
    },
    // Meaning block
    // Divider rule: hairlines run edge to edge. The page pads its content, so each block that
    // draws a line reaches back out to the screen edges and pads itself instead.
    meaningBlock: {
      marginHorizontal: -spacing.lg,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.lg,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.borderSecondary,
    },
    meaningText: {
      fontSize: fontSizes.body,
      lineHeight: lineHeights.body,
      color: colors.textPrimary,
    },
    // Verse list
    verseSection: {
      marginHorizontal: -spacing.lg,
      paddingHorizontal: spacing.lg,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.borderSecondary,
      paddingTop: spacing.md,
    },
    versesHeader: {
      ...typography.eyebrow,
      color: colors.textSecondary,
      textTransform: 'uppercase',
      marginBottom: spacing.sm,
    },
    verseRow: {
      marginHorizontal: -spacing.lg,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.borderSecondary,
      // The chevron sits at the row's right edge, centred, like on every other row
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    verseBody: {
      flex: 1,
      gap: spacing.xs,
    },
    verseRowPressed: {
      backgroundColor: colors.backgroundSecondary,
    },
    verseRef: {
      fontSize: fontSizes.bodySmall,
      fontWeight: fontWeights.semibold,
      color: colors.goldText,
    },
    verseSnippet: {
      fontSize: fontSizes.body,
      color: colors.textPrimary,
      lineHeight: lineHeights.body,
    },
    verseLoader: {
      alignSelf: 'flex-start',
      marginVertical: spacing.xs,
    },
    verseError: {
      fontSize: fontSizes.bodySmall,
      color: colors.textSecondary,
      fontStyle: 'italic',
    },
    // Pagination
    paginationRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: spacing.lg,
      gap: spacing.xl,
    },
    pageButton: {
      // An icon button: the button height, square
      width: controlSpecs.height,
      height: controlSpecs.height,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: controlSpecs.radius,
      backgroundColor: colors.control,
    },
    pageButtonDisabled: {
      opacity: interaction.disabledOpacity,
    },
    pageLabel: {
      fontSize: fontSizes.body,
      color: colors.textSecondary,
    },
    // Error / not-found
    centeredMessage: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: spacing.xxl,
      gap: spacing.md,
    },
    errorTitle: {
      fontSize: fontSizes.heading2,
      fontWeight: fontWeights.semibold,
      color: colors.textPrimary,
      textAlign: 'center',
    },
    errorBody: {
      fontSize: fontSizes.body,
      color: colors.textSecondary,
      textAlign: 'center',
    },
    // A standard primary button (the name is historical; it is not a pill)
    backButtonPill: {
      backgroundColor: colors.gold,
      paddingHorizontal: spacing.xl,
      borderRadius: controlSpecs.radius,
      minHeight: controlSpecs.height,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: spacing.sm,
    },
    backButtonPillText: {
      fontSize: controlSpecs.labelFontSize,
      fontWeight: fontWeights.onGold,
      color: colors.onGold,
    },
  });
