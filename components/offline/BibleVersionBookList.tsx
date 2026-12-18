import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { ConfirmationModal } from '@/components/ui/ConfirmationModal';
import { Icon } from '@/components/ui/Icon';
import { Tappable } from '@/components/ui/Tappable';
import { BIBLE_BOOKS } from '@/constants/bible-books';
import { useOfflineContext } from '@/contexts/OfflineContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useToast } from '@/contexts/ToastContext';
import { fontSizes, iconSizes, spacing, typography } from '@/theme/tokens';

interface BibleVersionBookListProps {
  versionKey: string;
}

export function BibleVersionBookList({ versionKey }: BibleVersionBookListProps) {
  const { colors } = useTheme();
  const { downloadBibleBook, deleteBibleBook, downloadedBibleBooks } = useOfflineContext();
  const { showToast } = useToast();
  // Single source of truth: the context already tracks downloaded books for
  // every version (refreshed after every download/delete), so read from it
  // instead of maintaining a parallel SQLite query here.
  const downloadedBooks = downloadedBibleBooks[versionKey] ?? [];
  const [actionBookId, setActionBookId] = useState<number | null>(null);
  const [bookToDelete, setBookToDelete] = useState<{ id: number; name: string } | null>(null);
  const [isDeleteConfirmVisible, setDeleteConfirmVisible] = useState(false);

  const askToDelete = (book: { id: number; name: string }) => {
    setBookToDelete(book);
    setDeleteConfirmVisible(true);
  };

  const handleDownload = async (bookId: number) => {
    setActionBookId(bookId);
    try {
      await downloadBibleBook(versionKey, bookId);
    } catch (err) {
      const isOffline = (err as { code?: string } | undefined)?.code === 'OFFLINE';
      showToast(
        isOffline ? "You're offline. Connect to the internet to download." : 'Download failed',
        { kind: 'error' }
      );
    } finally {
      setActionBookId(null);
    }
  };

  const handleDelete = async (bookId: number) => {
    setActionBookId(bookId);
    try {
      await deleteBibleBook(versionKey, bookId);
    } catch {
      showToast('Failed to delete book', { kind: 'error' });
    } finally {
      setActionBookId(null);
    }
  };

  const closeDeleteConfirm = () => setDeleteConfirmVisible(false);

  const confirmDelete = () => {
    if (!isDeleteConfirmVisible || !bookToDelete) return;
    setDeleteConfirmVisible(false);
    handleDelete(bookToDelete.id);
  };

  return (
    <View style={styles.container}>
      <Text style={[styles.sectionHeader, { color: colors.textSecondary }]}>
        {downloadedBooks.length} of {BIBLE_BOOKS.length} books downloaded
      </Text>
      {BIBLE_BOOKS.map((book) => {
        const isDownloaded = downloadedBooks.includes(book.id);
        const isActive = actionBookId === book.id;

        return (
          <View
            key={book.id}
            style={[styles.bookRow, { borderBottomColor: colors.borderSecondary }]}
          >
            <View style={styles.bookInfo}>
              <Text style={[styles.bookName, { color: colors.textPrimary }]}>{book.name}</Text>
              <Text style={[styles.bookMeta, { color: colors.textTertiary }]}>
                {book.chapterCount} chapters
              </Text>
            </View>
            {isActive ? (
              <ActivityIndicator size="small" color={colors.goldText} />
            ) : isDownloaded ? (
              <Tappable
                accessibilityRole="button"
                accessibilityLabel={`Delete ${book.name}`}
                hitSlop={6}
                onPress={() => askToDelete({ id: book.id, name: book.name })}
                style={styles.actionButton}
                testID={`book-delete-${book.id}`}
              >
                <Icon name="trash-outline" size={iconSizes.control} color={colors.error} />
              </Tappable>
            ) : (
              <Tappable
                accessibilityRole="button"
                accessibilityLabel={`Download ${book.name}`}
                hitSlop={6}
                onPress={() => handleDownload(book.id)}
                style={styles.actionButton}
                testID={`book-download-${book.id}`}
              >
                <Icon name="download-outline" size={iconSizes.control} color={colors.goldText} />
              </Tappable>
            )}
          </View>
        );
      })}
      <ConfirmationModal
        visible={isDeleteConfirmVisible}
        title="Delete Download"
        message={`Are you sure you want to delete ${bookToDelete?.name ?? ''}? You can always download it again.`}
        icon="trash-outline"
        onClose={closeDeleteConfirm}
        buttons={[
          { text: 'Cancel', style: 'cancel', onPress: closeDeleteConfirm },
          { text: 'Delete', style: 'destructive', onPress: confirmDelete },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  // Book rows start on the same 16 as the version row they open from
  container: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
  },
  loadingContainer: {
    padding: spacing.lg,
    alignItems: 'center',
  },
  sectionHeader: {
    ...typography.eyebrow,
    marginBottom: spacing.sm,
  },
  bookRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    // Divider rule: the hairline runs to both edges of the card, past the list's padding
    marginHorizontal: -spacing.lg,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  bookInfo: {
    flex: 1,
  },
  bookName: {
    fontSize: fontSizes.body,
  },
  bookMeta: {
    fontSize: fontSizes.caption,
    marginTop: 2,
  },
  actionButton: {
    padding: spacing.sm,
  },
});
