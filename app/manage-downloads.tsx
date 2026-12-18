/**
 * Manage Downloads Screen
 *
 * Allows users to manage offline content downloads organized by language.
 * Features:
 * - View available languages with bundled content (Bible, commentaries, topics)
 * - Download/delete all content for a language with one button
 * - User data auto-sync status
 * - View storage usage
 * - Check for updates
 * - Toggle offline mode and auto-sync
 */

import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ScriptureAudioSection } from '@/components/bible-brain/ScriptureAudioSection';
import { BibleVersionBookList } from '@/components/offline/BibleVersionBookList';
import { UnsyncedChangesRow } from '@/components/settings/UnsyncedChangesRow';
import { ConfirmationModal } from '@/components/ui/ConfirmationModal';
import { DrawerWideButton } from '@/components/ui/DrawerWideButton';
import { Icon, type IconName } from '@/components/ui/Icon';
import { PageHeader } from '@/components/ui/PageHeader';
import { SectionLabel } from '@/components/ui/SectionLabel';
import { Switch } from '@/components/ui/Switch';
import { Tappable } from '@/components/ui/Tappable';
import { useAuth } from '@/contexts/AuthContext';
import { useOfflineContext } from '@/contexts/OfflineContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useToast } from '@/contexts/ToastContext';
import type { DownloadInfo, DownloadStatus } from '@/services/offline';
import {
  controlSpecs,
  fontSizes,
  fontWeights,
  type getColors,
  iconSizes,
  iconSpecs,
  pageSpecs,
  pillSpecs,
  radii,
  spacing,
} from '@/theme/tokens';

export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${Number.parseFloat((bytes / k ** i).toFixed(1))} ${sizes[i]}`;
}

function formatDate(dateString?: string): string {
  if (!dateString) return 'Never';
  const date = new Date(dateString);
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function getStatusColor(status: DownloadStatus, colors: ReturnType<typeof getColors>): string {
  switch (status) {
    // "Done" is one of gold's jobs; green is not one of the app's colours
    case 'downloaded':
    case 'downloading':
      return colors.goldText;
    case 'update_available':
      return colors.warning;
    default:
      return colors.textTertiary;
  }
}

/** The wash behind a status label: the theme's gold wash for the gold ones, a faint tint otherwise */
function getStatusFill(status: DownloadStatus, colors: ReturnType<typeof getColors>): string {
  return status === 'downloaded' || status === 'downloading'
    ? colors.goldTint
    : `${getStatusColor(status, colors)}20`;
}

function getStatusText(status: DownloadStatus): string {
  switch (status) {
    case 'downloaded':
      return 'Downloaded';
    case 'update_available':
      return 'Update Available';
    case 'downloading':
      return 'Downloading...';
    default:
      return 'Not Downloaded';
  }
}

// Merged commentary + topic language bundle for display
interface CommentaryTopicBundle {
  languageCode: string;
  languageName: string;
  hasCommentaries: boolean;
  hasTopics: boolean;
  commentaryLanguageCode: string;
  topicLanguageCode: string;
  commentaryStatus: DownloadStatus;
  topicStatus: DownloadStatus;
  totalSizeBytes: number;
  overallStatus: DownloadStatus;
}

function deriveOverallStatus(
  s1: DownloadStatus = 'not_downloaded',
  s2: DownloadStatus = 'not_downloaded'
): DownloadStatus {
  const a = s1;
  const b = s2;
  if (a === 'downloading' || b === 'downloading') return 'downloading';
  if (a === 'downloaded' && b === 'downloaded') return 'downloaded';
  if (a === 'update_available' || b === 'update_available') return 'update_available';
  if (a === 'downloaded' || b === 'downloaded') return 'update_available'; // partial
  return 'not_downloaded';
}

function normalizeCode(code: string): string {
  return code.split('-')[0].toLowerCase();
}

function buildCommentaryTopicBundles(
  commentaryInfo: DownloadInfo[],
  topicsInfo: DownloadInfo[]
): CommentaryTopicBundle[] {
  const bundleMap = new Map<string, CommentaryTopicBundle>();

  for (const c of commentaryInfo) {
    const code = normalizeCode(c.key);
    bundleMap.set(code, {
      languageCode: code,
      languageName: c.name,
      hasCommentaries: true,
      hasTopics: false,
      commentaryLanguageCode: c.key,
      topicLanguageCode: code,
      commentaryStatus: c.status,
      topicStatus: 'not_downloaded',
      totalSizeBytes: c.size_bytes,
      overallStatus: c.status,
    });
  }

  for (const t of topicsInfo) {
    const code = normalizeCode(t.key);
    const existing = bundleMap.get(code);
    if (existing) {
      existing.hasTopics = true;
      existing.topicLanguageCode = t.key;
      existing.topicStatus = t.status;
      existing.totalSizeBytes += t.size_bytes;
      existing.overallStatus = deriveOverallStatus(existing.commentaryStatus, t.status);
    } else {
      bundleMap.set(code, {
        languageCode: code,
        languageName: t.name,
        hasCommentaries: false,
        hasTopics: true,
        commentaryLanguageCode: code,
        topicLanguageCode: t.key,
        commentaryStatus: 'not_downloaded',
        topicStatus: t.status,
        totalSizeBytes: t.size_bytes,
        overallStatus: t.status,
      });
    }
  }

  return Array.from(bundleMap.values());
}

function getContentDescription(bundle: CommentaryTopicBundle): string {
  const parts: string[] = [];
  if (bundle.hasCommentaries) parts.push('Commentaries');
  if (bundle.hasTopics) parts.push('Topics');
  return parts.join(' & ');
}

// --- Item Components ---

export interface DownloadItemProps {
  name: string;
  description?: string;
  status: DownloadStatus;
  sizeBytes: number;
  onDownload: () => void;
  onRequestDelete: () => void;
  isProcessing: boolean;
  colors: ReturnType<typeof getColors>;
  testID?: string;
}

function DownloadItem({
  name,
  description,
  status,
  sizeBytes,
  onDownload,
  onRequestDelete,
  isProcessing,
  colors,
  testID,
}: Readonly<DownloadItemProps>) {
  const styles = createStyles(colors);
  const isDownloaded = status === 'downloaded' || status === 'update_available';

  const handlePress = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (isDownloaded) {
      onRequestDelete();
    } else {
      onDownload();
    }
  };

  return (
    <Tappable
      style={styles.downloadItem}
      onPress={handlePress}
      disabled={isProcessing}
      accessibilityLabel={`${name}, ${getStatusText(status)}, ${formatBytes(sizeBytes)}`}
      accessibilityRole="button"
      testID={testID}
    >
      <View style={styles.downloadItemInfo}>
        <Text style={styles.downloadItemName}>{name}</Text>
        {description ? <Text style={styles.bundleDescription}>{description}</Text> : null}
        <View style={styles.downloadItemMeta}>
          <View style={[styles.statusBadge, { backgroundColor: getStatusFill(status, colors) }]}>
            <View style={[styles.statusDot, { backgroundColor: getStatusColor(status, colors) }]} />
            <Text style={[styles.statusText, { color: getStatusColor(status, colors) }]}>
              {getStatusText(status)}
            </Text>
          </View>
          <Text style={styles.sizeText}>{formatBytes(sizeBytes)}</Text>
        </View>
      </View>
      <View style={styles.downloadItemAction}>
        {isProcessing ? (
          <ActivityIndicator size="small" color={colors.goldText} />
        ) : (
          <Icon
            name={isDownloaded ? 'trash-outline' : 'cloud-download-outline'}
            size={iconSizes.control}
            color={isDownloaded ? colors.error : colors.goldText}
          />
        )}
      </View>
    </Tappable>
  );
}

export default function ManageDownloadsScreen() {
  const { showToast } = useToast();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { isAuthenticated } = useAuth();
  const styles = createStyles(colors);

  const {
    isInitialized,
    isAutoSyncEnabled,
    setAutoSyncEnabled,
    bibleVersionsInfo,
    commentaryInfo,
    topicsInfo,
    isUserDataSynced,
    isSyncing,
    syncProgress,
    lastSyncTime,
    setLastSyncTime,
    totalStorageUsed,
    refreshManifest,
    downloadBibleVersion,
    deleteBibleVersion,
    downloadCommentaries,
    deleteCommentaries,
    downloadTopics,
    deleteTopics,
    syncUserData,
    deleteAllData,
    checkForUpdates,
  } = useOfflineContext();

  const [isRefreshing, setIsRefreshing] = useState(false);
  const [processingItem, setProcessingItem] = useState<string | null>(null);
  const [expandedVersion, setExpandedVersion] = useState<string | null>(null);

  // Modal state
  const [confirmModal, setConfirmModal] = useState<{
    title: string;
    message: string;
    icon?: IconName;
    confirmText: string;
    onConfirm: () => void;
  } | null>(null);

  // Ref to hold the pending confirm action (keeps callback stable across renders)
  const pendingConfirmRef = useRef<(() => void) | null>(null);

  const showConfirm = useCallback(
    (opts: {
      title: string;
      message: string;
      icon?: IconName;
      confirmText: string;
      onConfirm: () => void;
    }) => {
      pendingConfirmRef.current = opts.onConfirm;
      setConfirmModal({
        title: opts.title,
        message: opts.message,
        icon: opts.icon,
        confirmText: opts.confirmText,
        onConfirm: opts.onConfirm,
      });
    },
    []
  );

  const closeConfirm = useCallback(() => {
    pendingConfirmRef.current = null;
    setConfirmModal(null);
  }, []);

  // Build merged commentary + topic bundles for display
  const commentaryTopicBundles = useMemo(
    () => buildCommentaryTopicBundles(commentaryInfo, topicsInfo),
    [commentaryInfo, topicsInfo]
  );

  // Refresh manifest on mount (only once when initialized)
  useEffect(() => {
    if (isInitialized) {
      refreshManifest().catch((e) => {
        if (__DEV__) console.warn('[ManageDownloads] Initial manifest refresh failed:', e);
      });
    }
  }, [isInitialized, refreshManifest]);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await refreshManifest();
    } catch (error) {
      console.error('Failed to refresh:', error);
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleCheckForUpdates = async () => {
    try {
      await checkForUpdates();
      showToast('Content is up to date!', { kind: 'success' });
    } catch {
      showToast('Failed to check for updates. Please try again.', { kind: 'error' });
    }
  };

  const handleDeleteAll = () => {
    showConfirm({
      title: 'Delete All Offline Data',
      message: 'Are you sure you want to delete all downloaded content? This cannot be undone.',
      icon: 'warning-outline',
      confirmText: 'Delete All',
      onConfirm: async () => {
        closeConfirm();
        try {
          await deleteAllData();
          if (setLastSyncTime) {
            setLastSyncTime(null);
          }
          showToast('All offline data has been deleted.', { kind: 'success' });
        } catch {
          showToast('Failed to delete offline data.', { kind: 'error' });
        }
      },
    });
  };

  const handleDownloadBibleVersion = async (versionKey: string) => {
    setProcessingItem(`bible:${versionKey}`);
    try {
      await downloadBibleVersion(versionKey);
    } catch (error) {
      console.error('Download failed:', error);
      showToast(`Failed to download: ${error instanceof Error ? error.message : String(error)}`, {
        kind: 'error',
      });
    } finally {
      setProcessingItem(null);
    }
  };

  const handleRequestDeleteBibleVersion = (versionKey: string, versionName: string) => {
    showConfirm({
      title: 'Delete Download',
      message: `Are you sure you want to delete ${versionName}? You can always download it again.`,
      icon: 'trash-outline',
      confirmText: 'Delete',
      onConfirm: async () => {
        closeConfirm();
        setProcessingItem(`bible:${versionKey}`);
        try {
          await deleteBibleVersion(versionKey);
        } catch {
          showToast('Failed to delete Bible version.', { kind: 'error' });
        } finally {
          setProcessingItem(null);
        }
      },
    });
  };

  const handleDownloadCommentaryTopics = async (bundle: CommentaryTopicBundle) => {
    setProcessingItem(`ct:${bundle.languageCode}`);
    try {
      const promises: Promise<void>[] = [];
      if (bundle.hasCommentaries && bundle.commentaryStatus !== 'downloaded') {
        promises.push(downloadCommentaries(bundle.commentaryLanguageCode));
      }
      if (bundle.hasTopics && bundle.topicStatus !== 'downloaded') {
        promises.push(downloadTopics(bundle.topicLanguageCode));
      }

      const results = await Promise.allSettled(promises);
      const failed = results.filter((r) => r.status === 'rejected');

      if (failed.length > 0) {
        const error = (failed[0] as PromiseRejectedResult).reason;
        console.error('Download partial failure:', error);
        showToast(
          `Failed to download some content: ${error instanceof Error ? error.message : String(error)}`,
          { kind: 'error' }
        );
      }
    } catch (error) {
      console.error('Download failed:', error);
      showToast(`Failed to download: ${error instanceof Error ? error.message : String(error)}`, {
        kind: 'error',
      });
    } finally {
      setProcessingItem(null);
    }
  };

  const handleRequestDeleteCommentaryTopics = (bundle: CommentaryTopicBundle) => {
    showConfirm({
      title: 'Delete Download',
      message: `Are you sure you want to delete all commentaries and topics for ${bundle.languageName}? You can always download them again.`,
      icon: 'trash-outline',
      confirmText: 'Delete',
      onConfirm: async () => {
        closeConfirm();
        setProcessingItem(`ct:${bundle.languageCode}`);
        try {
          const promises: Promise<void>[] = [];
          if (bundle.hasCommentaries)
            promises.push(deleteCommentaries(bundle.commentaryLanguageCode));
          if (bundle.hasTopics) promises.push(deleteTopics(bundle.topicLanguageCode));

          const results = await Promise.allSettled(promises);
          if (results.some((r) => r.status === 'rejected')) {
            showToast('Failed to delete some content.', { kind: 'error' });
          }
        } catch {
          showToast('Failed to delete content.', { kind: 'error' });
        } finally {
          setProcessingItem(null);
        }
      },
    });
  };

  const handleSyncUserData = async () => {
    setProcessingItem('user-data');
    try {
      await syncUserData();
      showToast('User data synced successfully!', { kind: 'success' });
    } catch {
      showToast('Failed to sync user data. Please try again.', { kind: 'error' });
    } finally {
      setProcessingItem(null);
    }
  };

  const handleBackPress = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.back();
  };

  if (!isInitialized) {
    return (
      <View style={[styles.container, styles.centered]}>
        <ActivityIndicator size="large" color={colors.goldText} />
        <Text style={styles.loadingText}>Loading...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Header */}
      <PageHeader
        title="Manage Downloads"
        onBack={handleBackPress}
        backAccessibilityLabel="Go back"
      />

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[
          styles.contentContainer,
          { paddingBottom: insets.bottom + spacing.xl },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
            tintColor={colors.goldText}
          />
        }
      >
        {/* Sync Progress */}
        {isSyncing && syncProgress && (
          <View style={styles.progressContainer}>
            <View style={styles.progressBar}>
              <View
                style={[
                  styles.progressFill,
                  { width: `${(syncProgress.current / syncProgress.total) * 100}%` },
                ]}
              />
            </View>
            <Text style={styles.progressText}>{syncProgress.message}</Text>
          </View>
        )}

        {/* Storage Summary */}
        <View style={styles.section}>
          <View style={styles.storageCard}>
            <View style={styles.storageInfo}>
              <Icon name="folder-outline" size={iconSizes.header} color={colors.goldText} />
              <View style={styles.storageText}>
                <Text style={styles.storageLabel}>Storage Used</Text>
                <Text style={styles.storageValue}>{formatBytes(totalStorageUsed)}</Text>
              </View>
            </View>
            {lastSyncTime && (
              <Text style={styles.lastSyncText}>
                Last sync: {formatDate(lastSyncTime.toISOString())}
              </Text>
            )}
          </View>
        </View>

        {/* Settings */}
        <View style={styles.section}>
          <SectionLabel>Settings</SectionLabel>
          <View style={styles.settingsCard}>
            <View style={styles.settingRow}>
              <View style={styles.settingInfo}>
                <Text style={styles.settingLabel}>Auto-Sync</Text>
                <Text style={styles.settingDescription}>Automatically check for updates daily</Text>
              </View>
              <Switch value={isAutoSyncEnabled} onValueChange={setAutoSyncEnabled} />
            </View>
          </View>
        </View>

        {/* Actions */}
        <View style={styles.section}>
          <Tappable
            style={styles.actionButton}
            onPress={handleCheckForUpdates}
            disabled={isSyncing}
          >
            <Icon name="sync-outline" size={iconSizes.control} color={colors.textPrimary} />
            <Text style={styles.actionButtonText}>Check for Updates</Text>
          </Tappable>
        </View>

        {/* User Data Sync (authenticated users only) */}
        {isAuthenticated && (
          <View style={styles.section}>
            <SectionLabel>User Data</SectionLabel>
            <View style={styles.settingsCard}>
              <View style={styles.settingRow}>
                <View style={styles.settingInfo}>
                  <Text style={styles.settingLabel}>Notes, Highlights & Bookmarks</Text>
                  <Text style={styles.settingDescription}>
                    {isUserDataSynced
                      ? 'Synced and available offline'
                      : 'Not yet synced for offline use'}
                  </Text>
                </View>
                <Tappable
                  hitSlop={8}
                  onPress={handleSyncUserData}
                  disabled={processingItem === 'user-data' || isSyncing}
                  style={styles.syncButton}
                  accessibilityLabel="Sync user data for offline use"
                  accessibilityRole="button"
                  testID="sync-user-data-button"
                >
                  {processingItem === 'user-data' ? (
                    <ActivityIndicator size="small" color={colors.goldText} />
                  ) : (
                    <Icon
                      name={isUserDataSynced ? 'checkmark-circle' : 'sync-outline'}
                      size={iconSizes.header}
                      color={colors.goldText}
                    />
                  )}
                </Tappable>
              </View>
            </View>
            <UnsyncedChangesRow style={styles.unsyncedRow} />
          </View>
        )}

        {/* Bible Versions */}
        <View style={styles.section}>
          <SectionLabel>Bible Versions</SectionLabel>
          <View style={styles.downloadList}>
            {bibleVersionsInfo.length === 0 ? (
              <Text style={styles.emptyText}>No Bible versions available. Pull to refresh.</Text>
            ) : (
              bibleVersionsInfo.map((version) => {
                const isExpanded = expandedVersion === version.key;
                const isDownloaded =
                  version.status === 'downloaded' || version.status === 'update_available';
                return (
                  <View key={version.key}>
                    <View style={styles.versionRow}>
                      <View style={styles.versionMain}>
                        <DownloadItem
                          name={version.name}
                          status={version.status}
                          sizeBytes={version.size_bytes}
                          onDownload={() => handleDownloadBibleVersion(version.key)}
                          onRequestDelete={() =>
                            handleRequestDeleteBibleVersion(version.key, version.name)
                          }
                          isProcessing={processingItem === `bible:${version.key}`}
                          colors={colors}
                        />
                      </View>
                      {isDownloaded && (
                        <Tappable
                          accessibilityRole="button"
                          accessibilityLabel={isExpanded ? 'Collapse' : 'Expand'}
                          hitSlop={12}
                          onPress={() => setExpandedVersion(isExpanded ? null : version.key)}
                          style={styles.expandButton}
                          testID={`expand-${version.key}`}
                        >
                          <Icon
                            name={isExpanded ? 'chevron-up' : 'chevron-down'}
                            size={iconSpecs.chevronSize}
                            color={colors.textSecondary}
                          />
                        </Tappable>
                      )}
                    </View>
                    {isExpanded && <BibleVersionBookList versionKey={version.key} />}
                  </View>
                );
              })
            )}
          </View>
        </View>

        {/* Narrated Bible (Bible Brain audio) */}
        <View style={styles.section}>
          <SectionLabel>Narrated Bible</SectionLabel>
          <View style={styles.downloadList}>
            <ScriptureAudioSection />
          </View>
        </View>

        {/* Commentaries & Topics */}
        <View style={styles.section}>
          <SectionLabel>Commentaries & Topics</SectionLabel>
          <View style={styles.downloadList}>
            {commentaryTopicBundles.length === 0 ? (
              <Text style={styles.emptyText}>No content available. Pull to refresh.</Text>
            ) : (
              commentaryTopicBundles.map((bundle) => (
                <DownloadItem
                  key={bundle.languageCode}
                  name={bundle.languageName}
                  description={getContentDescription(bundle)}
                  status={bundle.overallStatus}
                  sizeBytes={bundle.totalSizeBytes}
                  onDownload={() => handleDownloadCommentaryTopics(bundle)}
                  onRequestDelete={() => handleRequestDeleteCommentaryTopics(bundle)}
                  isProcessing={processingItem === `ct:${bundle.languageCode}`}
                  colors={colors}
                />
              ))
            )}
          </View>
        </View>

        {/* Danger Zone */}
        {totalStorageUsed > 0 && (
          <View style={styles.section}>
            <DrawerWideButton
              icon="trash-outline"
              label="Delete All Offline Data"
              onPress={handleDeleteAll}
              destructive
            />
          </View>
        )}
      </ScrollView>
      <ConfirmationModal
        visible={confirmModal !== null}
        title={confirmModal?.title ?? ''}
        message={confirmModal?.message ?? ''}
        icon={confirmModal?.icon ?? 'trash-outline'}
        onClose={closeConfirm}
        buttons={[
          { text: 'Cancel', style: 'cancel', onPress: closeConfirm },
          {
            text: confirmModal?.confirmText ?? 'Confirm',
            style: 'destructive',
            onPress: () => {
              if (pendingConfirmRef.current) {
                pendingConfirmRef.current();
              }
            },
          },
        ]}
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
    centered: {
      justifyContent: 'center',
      alignItems: 'center',
    },
    loadingText: {
      marginTop: spacing.lg,
      fontSize: fontSizes.body,
      color: colors.textSecondary,
    },
    scrollView: {
      flex: 1,
    },
    contentContainer: {
      paddingVertical: spacing.lg,
    },
    // One rhythm for every section: `pageSpecs` (label, 12, content, 32 to the next section)
    section: {
      marginBottom: pageSpecs.sectionGap,
      paddingHorizontal: pageSpecs.sidePadding,
    },
    progressContainer: {
      marginHorizontal: pageSpecs.sidePadding,
      marginBottom: pageSpecs.sectionGap,
      padding: pageSpecs.boxPadding,
      backgroundColor: colors.card,
      borderRadius: radii.lg,
      borderWidth: 1,
      borderColor: colors.borderSecondary,
    },
    progressBar: {
      height: 8,
      backgroundColor: colors.control,
      borderRadius: radii.full,
      overflow: 'hidden',
    },
    progressFill: {
      height: '100%',
      backgroundColor: colors.gold,
      borderRadius: radii.full,
    },
    progressText: {
      marginTop: spacing.sm,
      fontSize: fontSizes.bodySmall,
      color: colors.textSecondary,
      textAlign: 'center',
    },
    storageCard: {
      backgroundColor: colors.card,
      borderRadius: radii.lg,
      borderWidth: 1,
      borderColor: colors.borderSecondary,
      padding: pageSpecs.boxPadding,
    },
    storageInfo: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    storageText: {
      marginLeft: spacing.md,
    },
    storageLabel: {
      fontSize: fontSizes.bodySmall,
      color: colors.textSecondary,
    },
    storageValue: {
      fontSize: fontSizes.heading2,
      fontWeight: fontWeights.semibold,
      color: colors.textPrimary,
    },
    lastSyncText: {
      marginTop: spacing.md,
      fontSize: fontSizes.caption,
      color: colors.textTertiary,
    },
    unsyncedRow: {
      marginTop: spacing.sm,
    },
    settingsCard: {
      backgroundColor: colors.card,
      borderRadius: radii.lg,
      borderWidth: 1,
      borderColor: colors.borderSecondary,
      overflow: 'hidden',
    },
    settingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: pageSpecs.boxPadding,
    },
    settingInfo: {
      flex: 1,
      marginRight: spacing.md,
    },
    settingLabel: {
      fontSize: fontSizes.body,
      color: colors.textPrimary,
      marginBottom: 2,
    },
    // Supporting text under a row title: 14, secondary
    settingDescription: {
      fontSize: fontSizes.bodySmall,
      color: colors.textSecondary,
    },
    settingDivider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: colors.border,
      marginHorizontal: pageSpecs.sidePadding,
    },
    syncButton: {
      padding: 4,
    },
    // The app's standard button: grey fill, no outline
    actionButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.control,
      borderRadius: controlSpecs.radius,
      minHeight: controlSpecs.height,
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.lg,
      gap: spacing.xs,
    },
    actionButtonText: {
      fontSize: controlSpecs.labelFontSize,
      fontWeight: controlSpecs.labelFontWeight,
      color: colors.textPrimary,
    },
    downloadList: {
      backgroundColor: colors.card,
      borderRadius: radii.lg,
      borderWidth: 1,
      borderColor: colors.borderSecondary,
      overflow: 'hidden',
    },
    versionRow: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    versionMain: {
      flex: 1,
    },
    expandButton: {
      padding: pageSpecs.boxPadding,
      justifyContent: 'center',
      alignItems: 'center',
      // As tall as the row beside it and carrying the row's hairline on, so the line under a
      // downloaded version runs to the card's edge instead of stopping at this button
      alignSelf: 'stretch',
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    downloadItem: {
      flexDirection: 'row',
      alignItems: 'center',
      padding: pageSpecs.boxPadding,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    downloadItemInfo: {
      flex: 1,
    },
    downloadItemName: {
      fontSize: fontSizes.body,
      fontWeight: fontWeights.regular,
      color: colors.textPrimary,
      marginBottom: 2,
    },
    bundleDescription: {
      fontSize: fontSizes.bodySmall,
      color: colors.textSecondary,
      marginBottom: 6,
    },
    downloadItemMeta: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
    },
    // Tag: the one spec for status, count and reference labels
    statusBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      height: pillSpecs.tag.height,
      paddingHorizontal: pillSpecs.tag.paddingHorizontal,
      borderRadius: pillSpecs.radius,
      gap: 4,
    },
    statusDot: {
      width: 6,
      height: 6,
      borderRadius: radii.full,
    },
    statusText: {
      fontSize: pillSpecs.tag.labelFontSize,
      fontWeight: pillSpecs.tag.labelFontWeight,
    },
    sizeText: {
      fontSize: fontSizes.caption,
      color: colors.textTertiary,
    },
    downloadItemAction: {
      marginLeft: spacing.md,
      width: 32,
      alignItems: 'center',
    },
    emptyText: {
      padding: pageSpecs.boxPadding,
      fontSize: fontSizes.bodySmall,
      color: colors.textTertiary,
      textAlign: 'center',
    },
  });
