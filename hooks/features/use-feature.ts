import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useAuth } from '@/contexts/AuthContext';
import { resolveApiBaseUrl } from '@/lib/api/base-url';
import { featureKeys } from '@/lib/features/query-keys';
import { getFeatures } from '@/src/api/generated/sdk.gen';

export const FEATURES = {
  readingPlans: 'reading-plans',
  planGroups: 'plan-groups',
  planComments: 'plan-comments',
  memorize: 'memorize',
} as const;

export type FeatureKey = (typeof FEATURES)[keyof typeof FEATURES];
type Flags = Record<string, boolean>;

const FEATURES_STALE_MS = 60_000;
const SEEN_KEY = 'FEATURE_FLAGS_SEEN_V1';

/** The last answer per account ('guest' signed out), so an app opened offline keeps the server's choice. */
const seen = new Map<string, Flags>();
let seenLoaded: Promise<void> | null = null;
function loadSeen(): Promise<void> {
  seenLoaded ??= AsyncStorage.getItem(SEEN_KEY)
    .then((raw) => {
      const value = JSON.parse(raw ?? '{}') as Record<string, Flags>;
      for (const [owner, flags] of Object.entries(value))
        if (!seen.has(owner)) seen.set(owner, flags);
    })
    .catch(() => undefined);
  return seenLoaded;
}
function remember(owner: string, flags: Flags) {
  seen.set(owner, flags);
  AsyncStorage.setItem(SEEN_KEY, JSON.stringify(Object.fromEntries(seen))).catch(() => undefined);
}

/** Flags on for everyone, for a signed-out reader (a rollout share or a pin needs an account). */
async function publicFeatures(signal?: AbortSignal): Promise<Flags> {
  const response = await fetch(`${resolveApiBaseUrl()}/features/public`, { signal });
  if (!response.ok) throw new Error(`public feature flags answered ${response.status}`);
  return (await response.json()) as Flags;
}

/**
 * Whether a server feature flag is on: the account's flags when signed in, the flags on for
 * everyone when signed out. `whenUnknown` is the answer before the server has answered and when it
 * can't be reached: false for a feature still being tried, true for one that is live and only has
 * a flag to turn it off.
 */
export function useFeature(key: FeatureKey, { whenUnknown = false } = {}): boolean {
  const { isAuthenticated, user } = useAuth();
  const queryClient = useQueryClient();
  const userId = isAuthenticated ? (user?.id ?? null) : null;
  const owner = userId ?? 'guest';

  const query = useQuery<Flags>({
    networkMode: 'always',
    queryKey: featureKeys.account(userId),
    queryFn: async ({ signal }) => {
      void loadSeen();
      const flags = userId
        ? ((await getFeatures({ throwOnError: true, signal })).data as Flags)
        : await publicFeatures(signal);
      remember(owner, flags);
      return flags;
    },
    staleTime: FEATURES_STALE_MS,
    placeholderData: () => seen.get(owner),
  });

  useEffect(() => {
    void loadSeen();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void queryClient.invalidateQueries({ queryKey: featureKeys.all });
    });
    return () => subscription.remove();
  }, [queryClient]);

  // Until the server answers, the last answer this phone had; a failed request is not knowing
  const flags = query.isError ? undefined : query.data;
  const value = flags?.[key];
  return typeof value === 'boolean' ? value : whenUnknown;
}

/** Memorize is live; its flag only turns it off, so it shows until the server says otherwise. */
export const useMemorizeEnabled = () => useFeature(FEATURES.memorize, { whenUnknown: true });

/** For tests: forget the remembered answers. */
export function forgetSeenFeaturesForTests() {
  seen.clear();
  seenLoaded = Promise.resolve();
}
