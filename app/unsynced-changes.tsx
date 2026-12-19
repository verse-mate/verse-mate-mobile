import { useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, FlatList, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '@/components/ui/Icon';
import { PageHeader } from '@/components/ui/PageHeader';
import { Tappable } from '@/components/ui/Tappable';
import { getBookById } from '@/constants/bible-books';
import { getHighlightColor, type HighlightColor } from '@/constants/highlight-colors';
import { LOCAL_USER_DATA_QUERY_ROOTS, useOfflineContext } from '@/contexts/OfflineContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useToast } from '@/contexts/ToastContext';
import { useUnsyncedSummary } from '@/hooks/offline';
import { unsyncedKeys } from '@/lib/unsynced-changes/query-keys';
import {
  discardUnsyncedChange,
  retryUnsyncedEntry,
  StaleUserDataWriteError,
  type UnsyncedEntry,
} from '@/services/offline';
import {
  fontSizes,
  fontWeights,
  type getColors,
  iconSizes,
  lineHeights,
  pageSpecs,
  radii,
  spacing,
} from '@/theme/tokens';

function reference(entry: UnsyncedEntry): string | null {
  const book = entry.bookId === null ? undefined : getBookById(entry.bookId);
  if (!book || entry.chapterNumber === null) return null;
  const chapter = `${book.name} ${entry.chapterNumber}`;
  if (entry.type === 'BOOKMARK' || entry.verseStart === null) return chapter;
  const range =
    entry.verseEnd !== null && entry.verseEnd > entry.verseStart
      ? `${entry.verseStart}-${entry.verseEnd}`
      : `${entry.verseStart}`;
  return `${chapter}:${range}`;
}

export default function UnsyncedChanges() {
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const { colors, mode } = useTheme();
  const styles = createStyles(colors);
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const { isOnline, syncNow } = useOfflineContext();
  const { summary, epoch, isLoading, isError, reload } = useUnsyncedSummary();

  const refresh = () => queryClient.invalidateQueries({ queryKey: unsyncedKeys.all });

  const kindLabel = (entry: UnsyncedEntry) =>
    t(`settings.unsynced.kind_${entry.type.toLowerCase()}_${entry.kind}`);

  const itemName = (entry: UnsyncedEntry) => {
    const where = reference(entry);
    return where ? `${kindLabel(entry)}, ${where}` : kindLabel(entry);
  };

  const retry = async (entry: UnsyncedEntry) => {
    try {
      if (await retryUnsyncedEntry(entry, epoch)) syncNow();
    } catch (error) {
      if (!(error instanceof StaleUserDataWriteError)) {
        showToast(t('settings.unsynced.retry_failed'), { kind: 'error' });
      }
    } finally {
      await refresh();
    }
  };

  const discard = (entry: UnsyncedEntry) => {
    Alert.alert(
      t('settings.unsynced.discard_title'),
      t(
        entry.isNew ? 'settings.unsynced.discard_message_new' : 'settings.unsynced.discard_message',
        {
          item: itemName(entry),
        }
      ),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('settings.unsynced.discard'),
          style: 'destructive',
          onPress: async () => {
            try {
              await discardUnsyncedChange(entry, epoch);
            } catch {
              showToast(t('settings.unsynced.discard_failed'), { kind: 'error' });
            }
            await refresh();
            await queryClient.invalidateQueries({
              predicate: (query) => LOCAL_USER_DATA_QUERY_ROOTS.has(String(query.queryKey[0])),
            });
          },
        },
      ]
    );
  };

  const copy = async (text: string) => {
    await Clipboard.setStringAsync(text);
    showToast(t('settings.unsynced.copied'));
  };

  const renderEntry = ({ item: entry }: { item: UnsyncedEntry }) => {
    const where = reference(entry);
    const canDiscard = entry.isNew || isOnline;
    const id = entry.ids[0];
    const showText = Boolean(entry.text) && entry.kind !== 'DELETE';
    return (
      <View style={styles.card} testID={`unsynced-entry-${entry.ids[0]}`}>
        <View style={styles.titleRow}>
          {entry.color && (
            <View
              style={[
                styles.swatch,
                { backgroundColor: getHighlightColor(entry.color as HighlightColor, mode) },
              ]}
              accessible={false}
              importantForAccessibility="no"
            />
          )}
          <Text style={styles.title}>
            {where
              ? `${kindLabel(entry)} · ${where}`
              : t(`settings.unsynced.generic_${entry.type.toLowerCase()}`)}
          </Text>
        </View>
        {!where && <Text style={styles.secondary}>{kindLabel(entry)}</Text>}
        {showText && (
          <Text style={styles.body} numberOfLines={3}>
            {entry.text}
          </Text>
        )}
        <Text style={styles.secondary}>
          {t('settings.unsynced.made_on', {
            date: new Date(entry.createdAt).toLocaleDateString(i18n.language),
          })}
        </Text>
        <Text style={styles.reason}>{t(`settings.unsynced.reason_${entry.reason}`)}</Text>
        {entry.superseded && (
          <Text style={styles.secondary}>{t('settings.unsynced.replaced')}</Text>
        )}
        {!canDiscard && (
          <Text style={styles.secondary}>{t('settings.unsynced.discard_needs_connection')}</Text>
        )}
        <View style={styles.actions}>
          {!entry.superseded && (
            <Tappable
              onPress={() => retry(entry)}
              accessibilityRole="button"
              accessibilityLabel={`${t('settings.unsynced.retry')}, ${itemName(entry)}`}
              hitSlop={8}
              testID={`unsynced-retry-${id}`}
            >
              <Text style={styles.action}>{t('settings.unsynced.retry')}</Text>
            </Tappable>
          )}
          {canDiscard && (
            <Tappable
              onPress={() => discard(entry)}
              accessibilityRole="button"
              accessibilityLabel={`${t('settings.unsynced.discard')}, ${itemName(entry)}`}
              hitSlop={8}
              testID={`unsynced-discard-${id}`}
            >
              <Text style={[styles.action, styles.destructive]}>
                {t('settings.unsynced.discard')}
              </Text>
            </Tappable>
          )}
          {showText && (
            <Tappable
              onPress={() => copy(entry.text ?? '')}
              accessibilityRole="button"
              accessibilityLabel={`${t('settings.unsynced.copy')}, ${itemName(entry)}`}
              hitSlop={8}
              testID={`unsynced-copy-${id}`}
            >
              <Text style={styles.action}>{t('settings.unsynced.copy')}</Text>
            </Tappable>
          )}
        </View>
      </View>
    );
  };

  const waiting =
    summary.waiting > 0 ? (
      <Text style={styles.waiting}>
        {t('settings.unsynced.waiting', { count: summary.waiting })}
      </Text>
    ) : null;

  return (
    <View style={styles.container}>
      <PageHeader
        title={t('settings.unsynced.title')}
        onBack={() => router.back()}
        backTestID="unsynced-back-button"
      />
      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.goldText} />
        </View>
      ) : isError ? (
        <View style={styles.center} testID="unsynced-load-failed">
          <Icon name="alert-circle-outline" size={iconSizes.empty} color={colors.textDisabled} />
          <Text style={styles.emptySubtitle}>{t('settings.unsynced.load_failed')}</Text>
          <Tappable
            onPress={() => reload()}
            accessibilityRole="button"
            hitSlop={8}
            testID="unsynced-reload"
          >
            <Text style={styles.action}>{t('common.retry')}</Text>
          </Tappable>
        </View>
      ) : summary.entries.length === 0 && summary.waiting > 0 ? (
        <View style={styles.center} testID="unsynced-waiting">
          <Icon name="time-outline" size={iconSizes.empty} color={colors.textDisabled} />
          <Text style={styles.emptyTitle}>
            {t('settings.unsynced.waiting_title', { count: summary.waiting })}
          </Text>
          <Text style={styles.emptySubtitle}>{t('settings.unsynced.waiting_subtitle')}</Text>
        </View>
      ) : summary.entries.length === 0 ? (
        <View style={styles.center}>
          <Icon
            name="checkmark-circle-outline"
            size={iconSizes.empty}
            color={colors.textDisabled}
          />
          <Text style={styles.emptyTitle}>{t('settings.unsynced.empty_title')}</Text>
          <Text style={styles.emptySubtitle}>{t('settings.unsynced.empty_subtitle')}</Text>
        </View>
      ) : (
        <FlatList
          data={summary.entries}
          keyExtractor={(entry) => `${entry.type}:${entry.ids[0]}`}
          renderItem={renderEntry}
          ListHeaderComponent={<Text style={styles.intro}>{t('settings.unsynced.intro')}</Text>}
          ListFooterComponent={waiting ?? undefined}
          contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + spacing.lg }]}
          testID="unsynced-list"
        />
      )}
    </View>
  );
}

const createStyles = (colors: ReturnType<typeof getColors>) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.backgroundPage,
    },
    center: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: spacing.xl,
    },
    emptyTitle: {
      fontSize: fontSizes.heading2,
      fontWeight: fontWeights.semibold,
      color: colors.textPrimary,
      marginTop: spacing.lg,
      textAlign: 'center',
    },
    emptySubtitle: {
      fontSize: fontSizes.body,
      color: colors.textSecondary,
      marginTop: spacing.sm,
      textAlign: 'center',
      lineHeight: lineHeights.body,
    },
    list: {
      paddingTop: pageSpecs.topGap,
      gap: pageSpecs.itemGap,
    },
    intro: {
      fontSize: fontSizes.body,
      color: colors.textSecondary,
      lineHeight: lineHeights.body,
      marginHorizontal: pageSpecs.sidePadding,
    },
    card: {
      marginHorizontal: pageSpecs.sidePadding,
      padding: pageSpecs.boxPadding,
      backgroundColor: colors.card,
      borderRadius: radii.lg,
      borderWidth: 1,
      borderColor: colors.borderSecondary,
      gap: spacing.xs,
    },
    titleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    swatch: {
      width: 14,
      height: 14,
      borderRadius: 7,
    },
    title: {
      flex: 1,
      fontSize: fontSizes.body,
      fontWeight: fontWeights.semibold,
      color: colors.textPrimary,
    },
    body: {
      fontSize: fontSizes.body,
      color: colors.textPrimary,
      lineHeight: lineHeights.body,
    },
    secondary: {
      fontSize: fontSizes.bodySmall,
      color: colors.textSecondary,
    },
    reason: {
      fontSize: fontSizes.bodySmall,
      fontWeight: fontWeights.semibold,
      color: colors.textSecondary,
    },
    actions: {
      flexDirection: 'row',
      gap: spacing.xl,
      marginTop: spacing.sm,
    },
    action: {
      fontSize: fontSizes.body,
      fontWeight: fontWeights.semibold,
      color: colors.goldText,
    },
    destructive: {
      color: colors.error,
    },
    waiting: {
      fontSize: fontSizes.bodySmall,
      color: colors.textSecondary,
      textAlign: 'center',
      marginTop: spacing.md,
      marginHorizontal: pageSpecs.sidePadding,
    },
  });
