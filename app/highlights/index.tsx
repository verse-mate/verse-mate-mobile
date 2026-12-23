import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AutoHighlightSettings } from '@/components/settings/AutoHighlightSettings';
import { Icon } from '@/components/ui/Icon';
import { PageHeader } from '@/components/ui/PageHeader';
import { SectionLabel } from '@/components/ui/SectionLabel';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { type Highlight, useHighlights } from '@/hooks/bible/use-highlights';
import { highlightAllRuns } from '@/lib/highlights/highlight-all';
import {
  controlSpecs,
  fontSizes,
  fontWeights,
  type getColors,
  iconSizes,
  iconSpecs,
  interaction,
  lineHeights,
  pageSpecs,
  pillSpecs,
  radii,
  spacing,
  typography,
} from '@/theme/tokens';

/**
 * Bible book names mapping
 * Maps book ID to book name for display
 */
const BOOK_NAMES: Record<number, string> = {
  1: 'Genesis',
  2: 'Exodus',
  3: 'Leviticus',
  4: 'Numbers',
  5: 'Deuteronomy',
  6: 'Joshua',
  7: 'Judges',
  8: 'Ruth',
  9: '1 Samuel',
  10: '2 Samuel',
  11: '1 Kings',
  12: '2 Kings',
  13: '1 Chronicles',
  14: '2 Chronicles',
  15: 'Ezra',
  16: 'Nehemiah',
  17: 'Esther',
  18: 'Job',
  19: 'Psalms',
  20: 'Proverbs',
  21: 'Ecclesiastes',
  22: 'Song of Solomon',
  23: 'Isaiah',
  24: 'Jeremiah',
  25: 'Lamentations',
  26: 'Ezekiel',
  27: 'Daniel',
  28: 'Hosea',
  29: 'Joel',
  30: 'Amos',
  31: 'Obadiah',
  32: 'Jonah',
  33: 'Micah',
  34: 'Nahum',
  35: 'Habakkuk',
  36: 'Zephaniah',
  37: 'Haggai',
  38: 'Zechariah',
  39: 'Malachi',
  40: 'Matthew',
  41: 'Mark',
  42: 'Luke',
  43: 'John',
  44: 'Acts',
  45: 'Romans',
  46: '1 Corinthians',
  47: '2 Corinthians',
  48: 'Galatians',
  49: 'Ephesians',
  50: 'Philippians',
  51: 'Colossians',
  52: '1 Thessalonians',
  53: '2 Thessalonians',
  54: '1 Timothy',
  55: '2 Timothy',
  56: 'Titus',
  57: 'Philemon',
  58: 'Hebrews',
  59: 'James',
  60: '1 Peter',
  61: '2 Peter',
  62: '1 John',
  63: '2 John',
  64: '3 John',
  65: 'Jude',
  66: 'Revelation',
};

/**
 * Type for grouped highlights by chapter
 */
interface ChapterGroup {
  bookId: number;
  chapterNumber: number;
  bookName: string;
  highlights: Highlight[];
}

interface RunGroup {
  bookId: number;
  chapterNumber: number;
  bookName: string;
  run: Highlight[];
}

type ListItem = ({ kind: 'chapter' } & ChapterGroup) | ({ kind: 'run' } & RunGroup);

function listItems(highlights: Highlight[]): ListItem[] {
  const runs = highlightAllRuns(highlights);
  const inRun = new Set(runs.flatMap((run) => run.map((h) => h.highlight_id)));
  const items: ListItem[] = [
    ...runs.map((run) => ({
      kind: 'run' as const,
      bookId: run[0].book_id,
      chapterNumber: Math.min(...run.map((h) => h.chapter_number)),
      bookName: BOOK_NAMES[run[0].book_id] || `Book ${run[0].book_id}`,
      run,
    })),
    ...groupHighlightsByChapter(highlights.filter((h) => !inRun.has(h.highlight_id))).map(
      (group) => ({ kind: 'chapter' as const, ...group })
    ),
  ];
  return items.sort(
    (a, b) =>
      a.bookId - b.bookId ||
      a.chapterNumber - b.chapterNumber ||
      (a.kind === b.kind ? 0 : a.kind === 'run' ? -1 : 1)
  );
}

/**
 * Helper function to group highlights by chapter
 */
function groupHighlightsByChapter(highlights: Highlight[]): ChapterGroup[] {
  const groups = new Map<string, ChapterGroup>();

  for (const highlight of highlights) {
    // Use book_id and chapter_number directly from the highlight
    const bookId = highlight.book_id;
    const chapterNumber = highlight.chapter_number;
    const key = `${bookId}-${chapterNumber}`;

    if (!groups.has(key)) {
      groups.set(key, {
        bookId,
        chapterNumber,
        bookName: BOOK_NAMES[bookId] || `Book ${bookId}`,
        highlights: [],
      });
    }

    groups.get(key)?.highlights.push(highlight);
  }

  // Convert to array and sort by book/chapter
  return Array.from(groups.values()).sort((a, b) => {
    if (a.bookId !== b.bookId) {
      return a.bookId - b.bookId;
    }
    return a.chapterNumber - b.chapterNumber;
  });
}

/**
 * Highlights List Screen Component
 */
export default function HighlightsScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = createStyles(colors);
  const insets = useSafeAreaInsets();
  const { user, isAuthenticated, isLoading: isAuthLoading } = useAuth();
  const { allHighlights, isFetchingHighlights, refetchHighlights } = useHighlights({
    withWords: true,
  });

  const chapterGroups = useMemo(() => listItems(allHighlights), [allHighlights]);

  // Pull-to-refresh state
  const [refreshing, setRefreshing] = useState(false);

  /**
   * Handle refresh action
   */
  const handleRefresh = async () => {
    setRefreshing(true);
    await refetchHighlights();
    setRefreshing(false);
  };

  /**
   * Handle chapter group press
   * Opens screen with highlights for that chapter
   */
  const handleRunPress = async (group: RunGroup) => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push({
      pathname: '/highlights/[bookId]/[chapterNumber]',
      params: {
        bookId: String(group.bookId),
        chapterNumber: String(group.chapterNumber),
        bookName: group.bookName,
        run: String(group.run[0].highlight_id),
      },
    });
  };

  const handleChapterPress = async (group: ChapterGroup) => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push({
      pathname: '/highlights/[bookId]/[chapterNumber]',
      params: {
        bookId: String(group.bookId),
        chapterNumber: String(group.chapterNumber),
        bookName: group.bookName,
      },
    });
  };

  /**
   * Handle back button press
   * Navigate back to previous screen
   */
  const handleBackPress = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.back();
  };

  // Show loading indicator while auth state is being determined
  if (isAuthLoading) {
    return (
      <View style={styles.container}>
        <View style={styles.centerContent}>
          <ActivityIndicator size="large" color={colors.goldText} testID="highlights-loading" />
        </View>
      </View>
    );
  }

  // Logged-out users: show only auto-highlights section (no manual highlights)
  if (!isAuthenticated || !user) {
    return (
      <View style={styles.container}>
        <PageHeader
          title={t('highlights.title')}
          onBack={handleBackPress}
          backTestID="highlights-back-button"
        />
        <ScrollView style={styles.scrollView} contentContainerStyle={styles.scrollContent}>
          {/* Auto-Highlights Section */}
          <View style={styles.autoHighlightSection}>
            <SectionLabel>{t('highlights.auto_highlights')}</SectionLabel>
            <AutoHighlightSettings isLoggedIn={false} alwaysExpanded={true} />
          </View>
        </ScrollView>
      </View>
    );
  }

  // Show loading indicator while fetching highlights
  if (isFetchingHighlights && allHighlights.length === 0) {
    return (
      <View style={styles.container}>
        <PageHeader
          title={t('highlights.title')}
          onBack={handleBackPress}
          backTestID="highlights-back-button"
        />
        <View style={styles.centerContent}>
          <ActivityIndicator size="large" color={colors.goldText} testID="highlights-loading" />
        </View>
      </View>
    );
  }

  // Show empty state if no highlights exist (but still show auto-highlight settings)
  if (chapterGroups.length === 0) {
    return (
      <View style={styles.container}>
        <PageHeader
          title={t('highlights.title')}
          onBack={handleBackPress}
          backTestID="highlights-back-button"
        />
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.scrollContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              colors={[colors.goldText]}
            />
          }
        >
          {/* My Highlights Section Header */}
          <View style={styles.sectionHead}>
            <SectionLabel>{t('highlights.my_highlights')}</SectionLabel>
          </View>

          {/* Empty State */}
          <View style={styles.emptyStateContainer}>
            <Icon name="highlighter-outline" size={iconSizes.empty} color={colors.textDisabled} />
            <Text style={styles.emptyStateTitle}>{t('highlights.empty_title')}</Text>
            <Text style={styles.emptyStateSubtitle}>{t('highlights.empty_subtitle')}</Text>
          </View>

          {/* Divider */}
          <View style={[styles.autoHighlightSection, styles.sectionAfterList]}>
            <SectionLabel>{t('highlights.auto_highlights')}</SectionLabel>
            <AutoHighlightSettings isLoggedIn={isAuthenticated} alwaysExpanded={true} />
          </View>
        </ScrollView>
      </View>
    );
  }

  // Render highlights list with collapsible groups
  return (
    <View style={styles.container}>
      <PageHeader
        title={t('highlights.title')}
        onBack={handleBackPress}
        backTestID="highlights-back-button"
      />

      <FlatList
        data={chapterGroups}
        style={styles.scrollView}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: insets.bottom + spacing.sm },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            colors={[colors.goldText]}
          />
        }
        testID="highlights-list"
        keyExtractor={(item) =>
          item.kind === 'run'
            ? `run-${item.run[0].highlight_id}`
            : `${item.bookId}-${item.chapterNumber}`
        }
        renderItem={({ item: group }) => (
          <Pressable
            style={({ pressed }) => [styles.highlightItem, pressed && styles.highlightItemPressed]}
            onPress={() =>
              group.kind === 'run' ? handleRunPress(group) : handleChapterPress(group)
            }
            testID={
              group.kind === 'run'
                ? `run-group-${group.run[0].highlight_id}`
                : `chapter-group-${group.bookId}-${group.chapterNumber}`
            }
          >
            <View style={styles.highlightItemContent}>
              <View style={styles.highlightIconContainer}>
                <Icon name="highlighter-outline" size={iconSizes.header} color={colors.goldText} />
              </View>
              <Text style={styles.highlightText}>
                {group.kind === 'run'
                  ? t('highlights.run_title', {
                      words: String(group.run[0].selected_text).trim(),
                      book: group.bookName,
                    })
                  : `${group.bookName} ${group.chapterNumber}`}
              </Text>
            </View>

            <View style={styles.rightContent}>
              <View style={styles.countBadge}>
                <Text style={styles.countText}>
                  {group.kind === 'run' ? group.run.length : group.highlights.length}
                </Text>
              </View>
              <Icon
                name="chevron-forward"
                size={iconSpecs.chevronSize}
                color={colors.textSecondary}
              />
            </View>
          </Pressable>
        )}
        // The same "My Highlights" label as the empty page, so both states are one page
        ListHeaderComponent={
          <View style={styles.sectionHead}>
            <SectionLabel>{t('highlights.my_highlights')}</SectionLabel>
          </View>
        }
        ListFooterComponent={
          <>
            {/* Divider */}
            <View style={[styles.autoHighlightSection, styles.sectionAfterList]}>
              <SectionLabel>{t('highlights.auto_highlights')}</SectionLabel>
              <AutoHighlightSettings isLoggedIn={isAuthenticated} alwaysExpanded={true} />
            </View>
          </>
        }
      />
    </View>
  );
}

const createStyles = (colors: ReturnType<typeof getColors>) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.backgroundPage,
    },
    centerContent: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: spacing.xl,
    },
    emptyStateContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: spacing.xl,
      paddingVertical: spacing.xxl,
    },
    emptyStateTitle: {
      fontSize: fontSizes.heading2,
      fontWeight: fontWeights.semibold,
      color: colors.textPrimary,
      marginTop: spacing.lg,
      textAlign: 'center',
    },
    emptyStateSubtitle: {
      fontSize: fontSizes.body,
      color: colors.textSecondary,
      marginTop: spacing.sm,
      textAlign: 'center',
      lineHeight: lineHeights.body,
    },
    loginButton: {
      marginTop: spacing.xl,
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.xl,
      backgroundColor: colors.gold,
      borderRadius: controlSpecs.radius,
      minHeight: controlSpecs.height,
      // The label sits in the middle of the button
      alignItems: 'center',
      justifyContent: 'center',
    },
    loginButtonText: {
      fontSize: fontSizes.body,
      fontWeight: fontWeights.onGold,
      color: colors.onGold,
    },
    scrollView: {
      flex: 1,
    },
    scrollContent: {
      paddingTop: pageSpecs.topGap,
      paddingBottom: spacing.sm,
      gap: pageSpecs.itemGap, // Between cards
    },
    // A section: its label, then its content, with the page's side margin
    autoHighlightSection: {
      paddingHorizontal: pageSpecs.sidePadding,
    },
    // After the list of cards, the next section starts a full section gap down
    sectionAfterList: {
      marginTop: pageSpecs.sectionGap - pageSpecs.itemGap,
    },
    sectionHead: {
      paddingHorizontal: pageSpecs.sidePadding,
      // The label keeps its own 8 to the content: take back the gap the list adds between items
      marginBottom: -pageSpecs.itemGap,
    },
    // Updated Highlight Item Styles (Card)
    highlightItem: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: spacing.md,
      paddingHorizontal: pageSpecs.boxPadding,
      marginHorizontal: pageSpecs.sidePadding,
      backgroundColor: colors.card,
      borderRadius: radii.lg,
      borderWidth: 1,
      borderColor: colors.borderSecondary,
    },
    highlightItemPressed: {
      opacity: interaction.pressedOpacity,
    },
    highlightItemContent: {
      flexDirection: 'row',
      alignItems: 'center',
      flex: 1,
    },
    highlightIconContainer: {
      marginRight: spacing.sm,
    },
    highlightText: {
      flexShrink: 1,
      fontSize: fontSizes.body,
      fontWeight: fontWeights.regular,
      color: colors.textPrimary,
    },
    rightContent: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    // Count tag: the quiet look of `pillSpecs.tag`
    countBadge: {
      backgroundColor: colors.control,
      height: pillSpecs.tag.height,
      minWidth: pillSpecs.tag.height,
      paddingHorizontal: pillSpecs.tag.paddingHorizontal,
      borderRadius: pillSpecs.radius,
      alignItems: 'center',
      justifyContent: 'center',
    },
    countText: {
      ...typography.caption,
      fontSize: pillSpecs.tag.labelFontSize,
      fontWeight: pillSpecs.tag.labelFontWeight,
      color: colors.textSecondary,
    },
  });
