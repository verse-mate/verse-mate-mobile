/**
 * Notes List Screen
 *
 * Displays user's notes grouped by chapter in card-style list.
 * Tapping a chapter card navigates to the chapter notes detail screen.
 *
 * Features:
 * - Card-style chapter groups
 * - Group header format: "{Book Name} {Chapter Number}" with note count subtitle
 * - Navigation to detail view
 * - Pull-to-refresh functionality
 * - Empty state for no notes
 * - Authentication guard
 * - Loading state handling
 *
 * @see Task Group 6: Screen Integration - Notes List Screen
 * @see Spec: agent-os/specs/2025-11-05-notes-functionality/spec.md
 */

import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useState } from 'react';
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
import { Icon } from '@/components/ui/Icon';
import { PageHeader } from '@/components/ui/PageHeader';
import { Tappable } from '@/components/ui/Tappable';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useNotes } from '@/hooks/bible/use-notes';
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
import type { Note } from '@/types/notes';

/**
 * Type for grouped notes by chapter
 */
interface ChapterGroup {
  bookId: number;
  chapterNumber: number;
  bookName: string;
  notes: Note[];
}

/**
 * Helper function to group notes by chapter
 */
function groupNotesByChapter(notes: Note[]): ChapterGroup[] {
  const groups = new Map<string, ChapterGroup>();

  for (const note of notes) {
    const key = `${note.book_id}-${note.chapter_number}`;

    if (!groups.has(key)) {
      groups.set(key, {
        bookId: note.book_id,
        chapterNumber: note.chapter_number,
        bookName: note.book_name,
        notes: [],
      });
    }

    groups.get(key)?.notes.push(note);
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
 * Notes List Screen Component
 */
export default function NotesScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = createStyles(colors);
  const { user, isAuthenticated, isLoading: isAuthLoading } = useAuth();
  const { notes, isFetchingNotes, refetchNotes } = useNotes();

  // Pull-to-refresh state
  const [refreshing, setRefreshing] = useState(false);

  /**
   * Handle refresh action
   */
  const handleRefresh = async () => {
    setRefreshing(true);
    await refetchNotes();
    setRefreshing(false);
  };

  /**
   * Handle chapter group press
   * Navigates to detail screen
   */
  const handleChapterPress = async (group: ChapterGroup) => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push({
      pathname: '/notes/[bookId]/[chapterNumber]',
      params: {
        bookId: group.bookId,
        chapterNumber: group.chapterNumber,
        bookName: group.bookName,
      },
    });
  };

  /**
   * Handle login button press
   * Navigate to login screen
   */
  const handleLoginPress = () => {
    router.push('/auth/login');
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
          <ActivityIndicator size="large" color={colors.goldText} testID="notes-loading" />
        </View>
      </View>
    );
  }

  // Show login prompt if user is not authenticated
  if (!isAuthenticated || !user) {
    return (
      <View style={styles.container}>
        <PageHeader
          title={t('notes.title')}
          onBack={handleBackPress}
          backTestID="notes-back-button"
        />
        <View style={styles.centerContent}>
          <Icon name="document-text-outline" size={iconSizes.empty} color={colors.textDisabled} />
          <Text style={styles.emptyStateTitle}>{t('notes.login_required')}</Text>
          <Text style={styles.emptyStateSubtitle}>{t('notes.login_subtitle')}</Text>
          <Tappable
            style={styles.loginButton}
            onPress={handleLoginPress}
            testID="notes-login-button"
          >
            <Text style={styles.loginButtonText}>{t('auth.login.submit')}</Text>
          </Tappable>
        </View>
      </View>
    );
  }

  // Show loading indicator while fetching notes
  if (isFetchingNotes && notes.length === 0) {
    return (
      <View style={styles.container}>
        <PageHeader
          title={t('notes.title')}
          onBack={handleBackPress}
          backTestID="notes-back-button"
        />
        <View style={styles.centerContent}>
          <ActivityIndicator size="large" color={colors.goldText} testID="notes-loading" />
        </View>
      </View>
    );
  }

  // Group notes by chapter
  const chapterGroups = groupNotesByChapter(notes);

  // Show empty state if no notes exist
  if (chapterGroups.length === 0) {
    return (
      <View style={styles.container}>
        <PageHeader
          title={t('notes.title')}
          onBack={handleBackPress}
          backTestID="notes-back-button"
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
          <View style={styles.emptyStateContainer}>
            <Icon name="document-text-outline" size={iconSizes.empty} color={colors.textDisabled} />
            <Text style={styles.emptyStateTitle}>{t('notes.empty_title')}</Text>
            <Text style={styles.emptyStateSubtitle}>{t('notes.empty_subtitle')}</Text>
          </View>
        </ScrollView>
      </View>
    );
  }

  // Render notes list with card groups
  return (
    <View style={styles.container}>
      <PageHeader
        title={t('notes.title')}
        onBack={handleBackPress}
        backTestID="notes-back-button"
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
        testID="notes-list"
        keyExtractor={(item) => `${item.bookId}-${item.chapterNumber}`}
        renderItem={({ item: group }) => (
          <Pressable
            style={({ pressed }) => [styles.noteItem, pressed && styles.noteItemPressed]}
            onPress={() => handleChapterPress(group)}
            testID={`chapter-group-${group.bookId}-${group.chapterNumber}`}
          >
            <View style={styles.noteItemContent}>
              <View style={styles.noteIconContainer}>
                <Icon
                  name="document-text-outline"
                  size={iconSizes.header}
                  color={colors.goldText}
                />
              </View>
              <Text style={styles.noteText}>
                {group.bookName} {group.chapterNumber}
              </Text>
            </View>

            <View style={styles.rightContent}>
              <View style={styles.countBadge}>
                <Text style={styles.countText}>{group.notes.length}</Text>
              </View>
              <Icon
                name="chevron-forward"
                size={iconSpecs.chevronSize}
                color={colors.textSecondary}
              />
            </View>
          </Pressable>
        )}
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
      paddingVertical: spacing.xxl * 2,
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
      // The first row starts the same distance under the header as on every page
      paddingTop: pageSpecs.topGap,
      paddingBottom: spacing.sm,
      gap: pageSpecs.itemGap, // Between rows, the same on every list
    },
    noteItem: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: spacing.md, // The same row as Bookmarks and Highlights
      paddingHorizontal: pageSpecs.boxPadding,
      marginHorizontal: pageSpecs.sidePadding,
      backgroundColor: colors.card,
      borderRadius: radii.lg,
      borderWidth: 1,
      borderColor: colors.borderSecondary,
    },
    noteItemPressed: {
      opacity: interaction.pressedOpacity,
    },
    noteItemContent: {
      flexDirection: 'row',
      alignItems: 'center',
      flex: 1,
    },
    noteIconContainer: {
      marginRight: spacing.sm,
    },
    noteText: {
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
