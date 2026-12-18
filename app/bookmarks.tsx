/**
 * Bookmarks List Screen
 *
 * Displays user's bookmarked Bible chapters in a scrollable list.
 * Each item shows "Book Name Chapter#" format and navigates to the chapter on press.
 *
 * Features:
 * - ScrollView list of bookmarked chapters
 * - Navigation to chapter on item press
 * - Haptic feedback on press
 * - Empty state for no bookmarks
 * - Authentication guard
 * - Loading state handling
 * - Error state handling
 *
 * @see Task Group 5: Bookmarks List View
 * @see Spec: .agent-os/specs/2025-11-05-bookmark-chapters/spec.md (lines 30-36)
 *
 * @example
 * Navigation: router.push('/bookmarks')
 * Accessible from hamburger menu
 */

import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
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
import { useActiveView } from '@/hooks/bible';
import { useBookmarks } from '@/hooks/bible/use-bookmarks';
import {
  controlSpecs,
  fontSizes,
  fontWeights,
  type getColors,
  iconSizes,
  interaction,
  lineHeights,
  pageSpecs,
  radii,
  spacing,
} from '@/theme/tokens';

/**
 * Bookmarks Screen Component
 *
 * Layout:
 * - SafeAreaView for proper screen padding
 * - Header with "Bookmarks" title
 * - ScrollView list of bookmarked chapters
 * - Empty state when no bookmarks
 * - Login prompt when not authenticated
 * - Loading indicator during fetch
 *
 * List Item Format:
 * - "Book Name Chapter#" (e.g., "Genesis 1", "John 3")
 * - Pressable with visual feedback
 * - Navigates to /bible/{bookId}/{chapterNumber}
 */
export default function Bookmarks() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = createStyles(colors);
  const { user, isAuthenticated, isLoading: isAuthLoading } = useAuth();
  const { bookmarks, isFetchingBookmarks, removeBookmark } = useBookmarks();
  const { setActiveView } = useActiveView();

  /**
   * Handle bookmark item press
   *
   * Flow:
   * 1. Trigger haptic feedback
   * 2. Reset view to Bible (not explanations)
   * 3. Navigate to chapter using Expo Router
   */
  const handleBookmarkPress = async (bookId: number, chapterNumber: number) => {
    // Trigger haptic feedback
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    // Reset view to Bible before navigating
    // This ensures bookmarks always open in Bible view, not explanations
    await setActiveView('bible');

    // Navigate to chapter
    router.push(`/bible/${bookId}/${chapterNumber}`);
  };

  /**
   * Handle bookmark delete press
   */
  const handleDeletePress = (bookId: number, chapterNumber: number, bookName: string) => {
    Alert.alert(
      'Remove Bookmark',
      `Are you sure you want to remove the bookmark for ${bookName} ${chapterNumber}?`,
      [
        {
          text: 'Cancel',
          style: 'cancel',
        },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            await removeBookmark(bookId, chapterNumber);
          },
        },
      ]
    );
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
          <ActivityIndicator size="large" color={colors.goldText} testID="bookmarks-loading" />
        </View>
      </View>
    );
  }

  // Show login prompt if user is not authenticated
  if (!isAuthenticated || !user) {
    return (
      <View style={styles.container}>
        <PageHeader
          title={t('bookmarks.title')}
          onBack={handleBackPress}
          backTestID="bookmarks-back-button"
        />
        <View style={styles.centerContent}>
          <Icon name="bookmark-outline" size={iconSizes.empty} color={colors.textDisabled} />
          <Text style={styles.emptyStateTitle}>{t('bookmarks.login_required')}</Text>
          <Text style={styles.emptyStateSubtitle}>{t('bookmarks.login_subtitle')}</Text>
          <Tappable
            style={styles.loginButton}
            onPress={handleLoginPress}
            testID="bookmarks-login-button"
          >
            <Text style={styles.loginButtonText}>{t('auth.login.submit')}</Text>
          </Tappable>
        </View>
      </View>
    );
  }

  // Show loading indicator while fetching bookmarks
  if (isFetchingBookmarks) {
    return (
      <View style={styles.container}>
        <PageHeader
          title={t('bookmarks.title')}
          onBack={handleBackPress}
          backTestID="bookmarks-back-button"
        />
        <View style={styles.centerContent}>
          <ActivityIndicator size="large" color={colors.goldText} testID="bookmarks-loading" />
        </View>
      </View>
    );
  }

  // Show empty state if no bookmarks exist
  if (bookmarks.length === 0) {
    return (
      <View style={styles.container}>
        <PageHeader
          title={t('bookmarks.title')}
          onBack={handleBackPress}
          backTestID="bookmarks-back-button"
        />
        <View style={styles.centerContent}>
          <Icon name="bookmark-outline" size={iconSizes.empty} color={colors.textDisabled} />
          <Text style={styles.emptyStateTitle}>{t('bookmarks.empty_title')}</Text>
          <Text style={styles.emptyStateSubtitle}>{t('bookmarks.empty_subtitle')}</Text>
        </View>
      </View>
    );
  }

  // Render bookmarks list
  return (
    <View style={styles.container}>
      <PageHeader
        title={t('bookmarks.title')}
        onBack={handleBackPress}
        backTestID="bookmarks-back-button"
      />
      <FlatList
        data={bookmarks}
        style={styles.scrollView}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: insets.bottom + spacing.sm },
        ]}
        testID="bookmarks-list"
        keyExtractor={(item) => item.favorite_id.toString()}
        renderItem={({ item: bookmark }) => (
          <Pressable
            style={({ pressed }) => [styles.bookmarkItem, pressed && styles.bookmarkItemPressed]}
            onPress={() => handleBookmarkPress(bookmark.book_id, bookmark.chapter_number)}
            testID={`bookmark-item-${bookmark.book_id}-${bookmark.chapter_number}`}
          >
            <View style={styles.bookmarkItemContent}>
              <View style={styles.bookmarkIconContainer}>
                <Icon name="bookmark-outline" size={iconSizes.header} color={colors.goldText} />
              </View>
              <Text style={styles.bookmarkText}>
                {bookmark.book_name} {bookmark.chapter_number}
              </Text>
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Remove bookmark"
              onPress={() =>
                handleDeletePress(bookmark.book_id, bookmark.chapter_number, bookmark.book_name)
              }
              style={({ pressed }) => [
                styles.deleteButton,
                pressed && { opacity: interaction.pressedOpacity },
              ]}
              hitSlop={12}
            >
              <Icon name="trash-outline" size={iconSizes.header} color={colors.error} />
            </Pressable>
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
    bookmarkItem: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: spacing.md, // The same row as Notes and Highlights
      paddingHorizontal: pageSpecs.boxPadding,
      marginHorizontal: pageSpecs.sidePadding,
      backgroundColor: colors.card,
      borderRadius: radii.lg,
      borderWidth: 1,
      borderColor: colors.borderSecondary,
    },
    bookmarkItemPressed: {
      opacity: interaction.pressedOpacity,
    },
    bookmarkItemContent: {
      flexDirection: 'row',
      alignItems: 'center',
      flex: 1,
    },
    bookmarkIconContainer: {
      marginRight: spacing.sm,
    },
    bookmarkText: {
      fontSize: fontSizes.body, // Keeping established bigger font
      fontWeight: fontWeights.regular, // Regular weight
      color: colors.textPrimary,
    },
    // A bare red icon, like every other delete icon inside a row (Downloads); `hitSlop` on the
    // button keeps the tap area a full control
    deleteButton: {
      justifyContent: 'center',
      alignItems: 'center',
    },
  });
