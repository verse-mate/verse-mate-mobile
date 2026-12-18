/**
 * ShareButton Component
 *
 * Renders a pressable share icon that opens the system share sheet for a Bible chapter.
 * Features:
 * - Opens native share sheet with chapter URL
 * - Haptic feedback on press
 * - Error handling for share failures
 * - Accessibility support with proper labels
 *
 * Visual Design:
 * - Icon: Ionicons share-outline
 * - Size: 24px (from theme/tokens headerSpecs.iconSize)
 * - Color: black/dark (matches existing icon styling)
 * - Position: Right of notes button in chapter header
 *
 * @see Spec: agent-os/specs/2025-11-06-deep-linking/spec.md (lines 12-19)
 * @see Task Group 3: Share Functionality
 *
 * @example
 * ```tsx
 * <ShareButton bookId={1} chapterNumber={1} bookName="Genesis" />
 * <ShareButton bookId={43} chapterNumber={3} bookName="John" size={20} color={colors.textSecondary} />
 * ```
 */

import * as Haptics from 'expo-haptics';
import { t } from 'i18next';
import { Platform, Share, StyleSheet } from 'react-native';
import { Icon } from '@/components/ui/Icon';
import { Tappable } from '@/components/ui/Tappable';
import { useTheme } from '@/contexts/ThemeContext';
import { useToast } from '@/contexts/ToastContext';
import { AnalyticsEvent, analytics } from '@/lib/analytics';
import { getHeaderSpecs } from '@/theme/tokens';
import type { ContentTabType } from '@/types/bible';
import { generateChapterShareUrl } from '@/utils/sharing/generate-chapter-share-url';

/**
 * Props for ShareButton component
 */
export interface ShareButtonProps {
  /** Book ID (1-66) - optional if onShare is provided */
  bookId?: number;
  /** Chapter number (1-based) - optional if onShare is provided */
  chapterNumber?: number;
  /** Book name for share message (e.g., "Genesis", "John") - optional if onShare is provided */
  bookName?: string;
  /** Insight type to include in share URL (summary, byline, detailed) - optional */
  insightType?: ContentTabType;
  /** Custom share handler (for topics or custom sharing logic) */
  onShare?: () => void | Promise<void>;
  /** Icon size in pixels (default: 24px from headerSpecs.iconSize) */
  size?: number;
  /** Icon color (default: theme-aware textPrimary) */
  color?: string;
  /** Test ID for testing */
  testID?: string;
}

/**
 * ShareButton Component
 *
 * Displays a pressable share icon that opens system share sheet.
 *
 * Behavior:
 * - Triggers haptic feedback on press
 * - Opens native share sheet with chapter URL
 * - Handles share errors gracefully
 * - Generates shareable URL using generateChapterShareUrl()
 *
 * Share Message Format (i18n key `sharing.chapter.body`, spec feat-humanize-share):
 * "Reading [Book] [Chapter] — thought you might like this too. [URL]"
 *
 * Accessibility:
 * - accessibilityRole="button"
 * - accessibilityLabel for screen readers
 */
export function ShareButton({
  bookId,
  chapterNumber,
  bookName,
  insightType,
  size,
  color,
  onShare,
  testID,
}: ShareButtonProps) {
  const { showToast } = useToast();
  const { mode, colors } = useTheme();
  const specs = getHeaderSpecs(mode);

  // Use provided props or default to theme values
  const iconSize = size ?? specs.iconSize;
  const iconColor = color ?? colors.textPrimary;
  /**
   * Handle share button press
   *
   * Flow:
   * 1. Trigger haptic feedback immediately
   * 2. Generate shareable URL or use custom handler
   * 3. Open system share sheet
   * 4. Handle success/error cases
   */
  const handlePress = async () => {
    // If custom onShare handler is provided, use it
    if (onShare) {
      await onShare();
      return;
    }

    // Default chapter sharing logic
    try {
      // Trigger haptic feedback (non-blocking)
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

      // Validate bookId and chapterNumber before generating URL
      if (bookId === undefined || chapterNumber === undefined) {
        console.error(
          'ShareButton: bookId or chapterNumber is undefined when onShare is not provided.'
        );
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        showToast('Missing chapter information to share.', { kind: 'error' });
        return;
      }

      // Generate shareable URL with optional insight type
      const shareUrl = generateChapterShareUrl(bookId, chapterNumber, insightType);

      // Build share copy via i18n (spec: feat-humanize-share, br-hs-004)
      const title = t('sharing.chapter.title', {
        book: bookName,
        chapter: chapterNumber,
      });
      const message = t('sharing.chapter.body', {
        book: bookName,
        chapter: chapterNumber,
        url: shareUrl,
      });

      // Web: use Web Share API with clipboard fallback
      if (Platform.OS === 'web' && typeof navigator !== 'undefined') {
        if (navigator.share) {
          await navigator.share({
            title,
            text: message,
            url: shareUrl,
          });
        } else {
          await navigator.clipboard.writeText(message);
          showToast('Share link copied to clipboard.', { kind: 'success' });
        }
        analytics.track(AnalyticsEvent.CHAPTER_SHARED, { bookId, chapterNumber });
      } else {
        // Native: open system share sheet
        const result = await Share.share({
          title,
          message,
          url: shareUrl, // iOS uses this for better handling
        });

        if (result.action === Share.sharedAction) {
          analytics.track(AnalyticsEvent.CHAPTER_SHARED, { bookId, chapterNumber });
        }
      }
    } catch (error) {
      console.error('Failed to share chapter:', error);

      // Trigger error haptic feedback
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);

      // Show user-friendly error message
      showToast('Unable to share this chapter. Please try again.', { kind: 'error' });
    }
  };

  return (
    <Tappable
      onPress={handlePress}
      style={styles.iconButton}
      accessibilityLabel={
        bookName && chapterNumber ? `Share ${bookName} ${chapterNumber}` : 'Share'
      }
      accessibilityRole="button"
      testID={testID || 'share-button'}
    >
      <Icon name="share-outline" size={iconSize} color={iconColor} />
    </Tappable>
  );
}

const styles = StyleSheet.create({
  iconButton: {
    padding: 8,
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
