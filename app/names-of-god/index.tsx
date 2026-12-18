/**
 * NamesOfGodListScreen
 *
 * Browsable, searchable list of all divine names with language-filter chips.
 * Tapping a name navigates to the NameDetailScreen (/names-of-god/[nameId]).
 *
 * Route: /names-of-god
 */

import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '@/components/ui/Icon';
import { PageHeader } from '@/components/ui/PageHeader';
import { SearchField } from '@/components/ui/SearchField';
import { Tappable } from '@/components/ui/Tappable';
import { useTheme } from '@/contexts/ThemeContext';
import { filterByCategory, searchNames } from '@/services/names-of-god-use-case';
import {
  fontSizes,
  fontWeights,
  type getColors,
  iconSpecs,
  labelWeightOf,
  pageSpecs,
  pillSpecs,
  spacing,
  typography,
} from '@/theme/tokens';
import type { LanguageFilter, NameOfGod } from '@/types/names-of-god';

const LANGUAGE_FILTERS: LanguageFilter[] = ['All', 'Hebrew', 'Greek', 'Aramaic', 'English'];

export default function NamesOfGodListScreen() {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [query, setQuery] = useState('');
  const [languageFilter, setLanguageFilter] = useState<LanguageFilter>('All');

  const names = useMemo<NameOfGod[]>(() => {
    const byLanguage = filterByCategory(languageFilter);
    if (!query.trim()) return byLanguage;
    const bySearch = searchNames(query);
    const searchIds = new Set(bySearch.map((n) => n.id));
    return byLanguage.filter((n) => searchIds.has(n.id));
  }, [query, languageFilter]);

  const handleBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  const handleNamePress = (name: NameOfGod) => {
    router.push(`/names-of-god/${name.id}`);
  };

  const renderItem = ({ item }: { item: NameOfGod }) => (
    <Pressable
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
      onPress={() => handleNamePress(item)}
      testID={`name-row-${item.id}`}
      accessibilityRole="button"
      accessibilityLabel={item.nameEn}
    >
      <View style={styles.rowContent}>
        {/* The language tag sits on its own line above the name, never beside it */}
        <View style={styles.langBadge}>
          <Text style={styles.langBadgeText} numberOfLines={1}>
            {item.language}
          </Text>
        </View>
        <View style={styles.rowText}>
          <Text style={styles.nameEn}>{item.nameEn}</Text>
          <Text style={styles.transliteration}>{item.transliteration}</Text>
          <Text style={styles.meaning} numberOfLines={1}>
            {item.meaning}
          </Text>
        </View>
      </View>
      <Icon name="chevron-forward" size={iconSpecs.chevronSize} color={colors.textSecondary} />
    </Pressable>
  );

  return (
    <View style={styles.container} testID="names-of-god-list-screen">
      {/* Header */}
      <PageHeader
        title={t('names_of_god.title')}
        onBack={handleBack}
        backTestID="names-list-back"
      />

      {/* Search */}
      <SearchField
        value={query}
        onChangeText={setQuery}
        placeholder={t('names_of_god.search_placeholder')}
        style={styles.searchRow}
        testID="names-search-input"
        clearTestID="names-search-clear"
      />

      {/* Language filter chips: one line that scrolls sideways when it is wider than the screen */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        style={styles.filterScroll}
        contentContainerStyle={styles.filterRow}
      >
        {LANGUAGE_FILTERS.map((lang) => (
          <Tappable
            hitSlop={{ top: 6, bottom: 6 }}
            key={lang}
            style={[styles.chip, languageFilter === lang && styles.chipActive]}
            onPress={() => setLanguageFilter(lang)}
            testID={`filter-chip-${lang}`}
          >
            <Text
              style={[styles.chipText, languageFilter === lang && styles.chipTextActive]}
              numberOfLines={1}
            >
              {lang === 'All'
                ? t('names_of_god.filter_all')
                : t(`names_of_god.language_${lang.toLowerCase()}`)}
            </Text>
          </Tappable>
        ))}
      </ScrollView>

      {/* Count */}
      <Text style={styles.countLabel}>
        {t('names_of_god.names_count', { count: names.length })}
      </Text>

      {/* List */}
      <FlatList
        data={names}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        contentContainerStyle={[styles.listContent, { paddingBottom: insets.bottom + spacing.xl }]}
        showsVerticalScrollIndicator={false}
        testID="names-list"
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyText}>{t('names_of_god.no_results')}</Text>
          </View>
        }
      />
    </View>
  );
}

const createStyles = (colors: ReturnType<typeof getColors>) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    // Where the search field sits; the field itself is `SearchField`
    searchRow: {
      marginTop: pageSpecs.topGap,
      marginBottom: spacing.md,
      marginHorizontal: pageSpecs.sidePadding,
    },
    filterScroll: {
      flexGrow: 0,
      marginBottom: spacing.sm,
    },
    filterRow: {
      flexDirection: 'row',
      gap: spacing.sm,
      paddingHorizontal: pageSpecs.sidePadding,
    },
    chip: {
      height: pillSpecs.chip.height,
      paddingHorizontal: pillSpecs.chip.paddingHorizontal,
      borderRadius: pillSpecs.radius,
      // On the page itself, so the same grey as the tab track
      backgroundColor: colors.tabTrack,
      alignItems: 'center',
      justifyContent: 'center',
    },
    chipActive: {
      backgroundColor: colors.gold,
    },
    chipText: {
      fontSize: pillSpecs.chip.labelFontSize,
      fontWeight: labelWeightOf(colors),
      color: colors.textPrimary,
    },
    chipTextActive: {
      color: colors.onGold,
      fontWeight: fontWeights.onGold,
    },
    countLabel: {
      ...typography.eyebrow,
      color: colors.textSecondary,
      paddingHorizontal: pageSpecs.sidePadding,
      marginBottom: spacing.sm,
      textTransform: 'uppercase',
    },
    // No side padding on the list itself: each row carries the page margin, so the hairline
    // under it runs edge to edge (the divider rule)
    listContent: {},
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: pageSpecs.sidePadding,
      paddingVertical: spacing.md,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.borderSecondary,
    },
    rowPressed: {
      backgroundColor: colors.backgroundSecondary,
    },
    rowContent: {
      flex: 1,
      gap: pillSpecs.tag.titleGap,
    },
    rowText: {
      gap: 2,
    },
    nameEn: {
      fontSize: fontSizes.body,
      fontWeight: fontWeights.semibold,
      color: colors.textPrimary,
    },
    transliteration: {
      fontSize: fontSizes.bodySmall,
      fontStyle: 'italic',
      color: colors.goldText,
    },
    meaning: {
      fontSize: fontSizes.bodySmall,
      color: colors.textSecondary,
    },
    // Quiet tag
    langBadge: {
      alignSelf: 'flex-start',
      height: pillSpecs.tag.height,
      paddingHorizontal: pillSpecs.tag.paddingHorizontal,
      borderRadius: pillSpecs.radius,
      // On the page itself, so the same grey as the tab track
      backgroundColor: colors.tabTrack,
      justifyContent: 'center',
    },
    langBadgeText: {
      fontSize: pillSpecs.tag.labelFontSize,
      fontWeight: pillSpecs.tag.labelFontWeight,
      color: colors.textSecondary,
    },
    empty: {
      paddingTop: spacing.xxl,
      alignItems: 'center',
    },
    emptyText: {
      fontSize: fontSizes.body,
      color: colors.textSecondary,
    },
  });
