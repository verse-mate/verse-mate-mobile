import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useAuth } from '@/contexts/AuthContext';
import { featureKeys } from '@/lib/features/query-keys';
import { getFeatures } from '@/src/api/generated/sdk.gen';

export const FEATURES = {
  readingPlans: 'reading-plans',
  planGroups: 'plan-groups',
} as const;

export type FeatureKey = (typeof FEATURES)[keyof typeof FEATURES];

const FEATURES_STALE_MS = 60_000;

export function useFeature(key: FeatureKey): boolean {
  const { isAuthenticated, user } = useAuth();
  const queryClient = useQueryClient();
  const userId = isAuthenticated ? (user?.id ?? null) : null;

  const query = useQuery({
    networkMode: 'always',
    queryKey: featureKeys.account(userId),
    queryFn: async () => (await getFeatures({ throwOnError: true })).data,
    enabled: userId !== null,
    staleTime: FEATURES_STALE_MS,
  });

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void queryClient.invalidateQueries({ queryKey: featureKeys.all });
    });
    return () => subscription.remove();
  }, [queryClient]);

  return userId !== null && !query.isError && query.data?.[key] === true;
}
