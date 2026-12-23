/**
 * OfflineIndicator Component
 *
 * Small icon badge in header that appears when device is offline.
 * Displays a cloud with slash icon to indicate no network connection.
 * Pressing it shows sync status info (pending actions, last sync time).
 */

import { useCallback, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { BlurredBackdrop } from '@/components/ui/BlurredBackdrop';
import { Icon } from '@/components/ui/Icon';
import { Tappable } from '@/components/ui/Tappable';
import { MODAL_ORIENTATIONS } from '@/constants/modal';
import { useOfflineContext } from '@/contexts/OfflineContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useOfflineStatus } from '@/hooks/bible/use-offline-status';
import { useElevatedTheme } from '@/hooks/use-elevated-theme';
import { useModalSideInsets } from '@/hooks/use-modal-side-insets';
import { getPendingSyncActions } from '@/services/offline';
import { floatingEdge } from '@/theme/recipes';
import {
  dialogSpecs,
  fontWeights,
  getHeaderSpecs,
  iconSizes,
  shadowsOf,
  spacing,
  typography,
} from '@/theme/tokens';

export function OfflineIndicator() {
  const { colors, mode } = useTheme();
  // A dialog opens in its own window: keep it clear of the side insets (see the hook)
  const modalSideInsets = useModalSideInsets();
  // The note is a small dialog, so its divider takes the floating-surface line colour
  const { colors: lifted } = useElevatedTheme();
  const { isOffline } = useOfflineStatus();
  const { lastSyncTime, isSyncing } = useOfflineContext();
  const specs = getHeaderSpecs(mode);
  const [showInfo, setShowInfo] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);

  const handlePress = useCallback(async () => {
    try {
      const actions = await getPendingSyncActions();
      setPendingCount(actions.length);
    } catch {
      setPendingCount(0);
    }
    setShowInfo(true);
  }, []);

  // Hide indicator when online
  if (!isOffline) {
    return null;
  }

  const formatLastSync = () => {
    if (!lastSyncTime) return 'Never synced';
    const diff = Date.now() - lastSyncTime.getTime();
    const minutes = Math.floor(diff / 60000);
    if (minutes < 1) return 'Just now';
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    return `${days}d ago`;
  };

  return (
    <>
      <Tappable
        style={styles.container}
        testID="offline-indicator"
        onPress={handlePress}
        accessibilityRole="button"
        accessibilityLabel="Offline mode - tap for details"
      >
        <Icon name="cloud-offline-outline" size={specs.iconSize} color={colors.textTertiary} />
      </Tappable>

      <Modal
        supportedOrientations={MODAL_ORIENTATIONS}
        visible={showInfo}
        transparent
        animationType="fade"
        onRequestClose={() => setShowInfo(false)}
      >
        <Pressable style={[styles.backdrop, modalSideInsets]} onPress={() => setShowInfo(false)}>
          <BlurredBackdrop />
          <View
            style={[
              styles.tooltip,
              floatingEdge(colors, 'none'),
              shadowsOf(colors).dialog,
              { backgroundColor: colors.backgroundElevated },
            ]}
          >
            <View style={styles.tooltipRow}>
              <Icon
                name="cloud-offline-outline"
                size={iconSizes.control}
                color={colors.textTertiary}
              />
              <Text style={[styles.tooltipTitle, { color: colors.textPrimary }]}>
                You&apos;re offline
              </Text>
            </View>

            <View style={[styles.tooltipDivider, { backgroundColor: lifted.borderSecondary }]} />

            <View style={styles.tooltipRow}>
              <Icon name="time-outline" size={iconSizes.small} color={colors.textSecondary} />
              <Text style={[styles.tooltipText, { color: colors.textSecondary }]}>
                Last sync: {formatLastSync()}
              </Text>
            </View>

            {pendingCount > 0 && (
              <View style={styles.tooltipRow}>
                <Icon name="sync-outline" size={iconSizes.small} color={colors.textSecondary} />
                <Text style={[styles.tooltipText, { color: colors.textSecondary }]}>
                  {pendingCount} pending {pendingCount === 1 ? 'change' : 'changes'} to sync
                </Text>
              </View>
            )}

            {isSyncing && (
              <View style={styles.tooltipRow}>
                <Icon name="refresh-outline" size={iconSizes.small} color={colors.goldText} />
                <Text style={[styles.tooltipText, { color: colors.goldText }]}>Syncing...</Text>
              </View>
            )}
          </View>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  // A small dialog: the corner and padding of every dialog, which is the drawer's corner
  tooltip: {
    borderRadius: dialogSpecs.radius,
    padding: dialogSpecs.padding,
    width: 300,
  },
  tooltipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: 4,
  },
  tooltipTitle: {
    ...typography.body,
    fontWeight: fontWeights.semibold,
  },
  tooltipText: {
    ...typography.caption,
  },
  tooltipDivider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: spacing.sm,
    // Divider rule: runs to both edges of the popover, past its padding
    marginHorizontal: -dialogSpecs.padding,
  },
});
