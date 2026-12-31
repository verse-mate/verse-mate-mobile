import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { lt as semverLt } from 'semver';
import { AnalyticsEvent, analytics } from '@/lib/analytics';
import { timeLimitReached } from '@/lib/analytics/app-timings';
import { client } from '@/src/api/generated/client.gen';

const CACHE_KEY = 'VERSION_POLICY_CACHE';
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const FETCH_TIMEOUT_MS = 5000;

interface VersionPolicyResponse {
  minVersion: string;
  version: string;
  releaseNotes: string;
}

interface CachedVersionPolicy {
  data: VersionPolicyResponse;
  fetchedAt: number;
}

export interface VersionPolicyResult {
  mustUpgrade: boolean;
  minVersion: string;
  version: string;
  releaseNotes: string;
}

async function fetchVersionPolicy(): Promise<VersionPolicyResponse> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(timeLimitReached()), FETCH_TIMEOUT_MS);
  try {
    const { data, error } = await client.get<{ 200: VersionPolicyResponse }, unknown, false>({
      url: '/api/version-policy',
      // The backend raises minVersion to the version live on this platform's store, so the
      // update prompt appears once a new release can be downloaded here. Builds without this
      // parameter are told apart by their User-Agent.
      query: { platform: Platform.OS },
      signal: controller.signal,
    });
    if (error || !data) throw new Error('Version policy fetch failed');
    return data;
  } finally {
    clearTimeout(timeoutId);
  }
}

async function getCachedPolicy(): Promise<VersionPolicyResponse | null> {
  try {
    const raw = await AsyncStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const cached: CachedVersionPolicy = JSON.parse(raw);
    if (Date.now() - cached.fetchedAt < CACHE_TTL_MS) return cached.data;
    return null;
  } catch {
    return null;
  }
}

async function setCachedPolicy(data: VersionPolicyResponse): Promise<void> {
  try {
    const cached: CachedVersionPolicy = { data, fetchedAt: Date.now() };
    await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(cached));
  } catch {
    // Cache write failure is non-fatal
  }
}

/**
 * Check the version policy against the running app version.
 * Returns mustUpgrade: true if appVersion < minVersion (uses semver.lt).
 * Fails open (mustUpgrade: false) on any network or parse error.
 * Fires version_policy_fetched analytics event with result: success|error.
 */
export async function checkVersionPolicy(currentVersion: string): Promise<VersionPolicyResult> {
  const failOpen: VersionPolicyResult = {
    mustUpgrade: false,
    minVersion: '0.0.0',
    version: '0.0.0',
    releaseNotes: '',
  };

  try {
    let policy = await getCachedPolicy();
    if (!policy) {
      policy = await fetchVersionPolicy();
      await setCachedPolicy(policy);
    }
    const mustUpgrade = semverLt(currentVersion, policy.minVersion) ?? false;
    analytics.track(AnalyticsEvent.VERSION_POLICY_FETCHED, {
      result: 'success',
      currentVersion,
      minVersion: policy.minVersion,
    });
    return { mustUpgrade, ...policy };
  } catch {
    analytics.track(AnalyticsEvent.VERSION_POLICY_FETCHED, {
      result: 'error',
      currentVersion,
      minVersion: '0.0.0',
    });
    return failOpen;
  }
}
