import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Platform } from 'react-native';
import { useAuth } from '@/contexts/AuthContext';
import { unsyncedKeys } from '@/lib/unsynced-changes/query-keys';
import { getUnsyncedSummary, type UnsyncedSummary } from '@/services/offline';
import { currentUserDataEpoch } from '@/services/offline/user-data-epoch';

const NOTHING_UNSYNCED: UnsyncedSummary = { entries: [], waiting: 0 };

type ReadSummary = UnsyncedSummary & { epoch: number };

async function readUnsyncedSummary(): Promise<ReadSummary> {
  const epoch = currentUserDataEpoch();
  return { ...(await getUnsyncedSummary()), epoch };
}

export function useUnsyncedSummary() {
  const { user, isAuthenticated } = useAuth();
  const enabled = isAuthenticated && Platform.OS !== 'web';
  const query = useQuery({
    queryKey: unsyncedKeys.summary(user?.id ?? null),
    queryFn: readUnsyncedSummary,
    networkMode: 'always',
    staleTime: 0,
    enabled,
  });
  return {
    summary: enabled ? (query.data ?? NOTHING_UNSYNCED) : NOTHING_UNSYNCED,
    epoch: query.data?.epoch ?? currentUserDataEpoch(),
    isLoading: enabled && query.isLoading,
    isError: enabled && query.isError,
    reload: query.refetch,
  };
}

export function useLogoutWithUnsavedChanges() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const { t } = useTranslation();
  const reading = useRef(false);

  return useCallback(
    async (
      logOut: () => void,
      nothingUnsaved: () => void,
      review: () => void = () => router.push('/unsynced-changes')
    ) => {
      if (reading.current) return;
      reading.current = true;
      let count: number | null;
      try {
        const summary =
          Platform.OS === 'web'
            ? NOTHING_UNSYNCED
            : await queryClient.fetchQuery({
                queryKey: unsyncedKeys.summary(userId),
                queryFn: readUnsyncedSummary,
                staleTime: 0,
                networkMode: 'always',
              });
        count = summary.entries.length + summary.waiting;
      } catch {
        count = null;
      } finally {
        reading.current = false;
      }
      if (count === 0) {
        nothingUnsaved();
        return;
      }
      Alert.alert(
        t('settings.unsynced.logout_title'),
        count === null
          ? t('settings.unsynced.logout_message_unknown')
          : t('settings.unsynced.logout_message', { count }),
        [
          { text: t('common.cancel'), style: 'cancel' },
          { text: t('settings.unsynced.review'), onPress: review },
          { text: t('settings.logout'), style: 'destructive', onPress: logOut },
        ]
      );
    },
    [queryClient, userId, t]
  );
}
