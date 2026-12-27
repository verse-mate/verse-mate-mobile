/**
 * PostHog Analytics Provider
 *
 * Wraps the application with PostHog analytics when API key is available.
 * Provides graceful degradation when PostHog is not configured.
 *
 * @see Task 4.5 - Language and country settings on app launch
 * @see Task 4.6 - Platform super property and is_registered tracking
 * @see Time-Based Analytics Spec - Phase 1: Lifecycle events and user properties
 */

import { PostHogProvider, usePostHog } from 'posthog-react-native';
import { useEffect, useRef, type ReactNode } from 'react';
import { Platform } from 'react-native';
import * as Localization from 'expo-localization';

import { withoutInvitationCodes } from '@/lib/analytics/invitation-codes';
import { watchRecorder } from '@/lib/analytics/recording';
import { setPostHogInstance } from '@/lib/api/client-interceptors';

// PostHog instance for error tracking (set after initialization)
let posthogInstance: ReturnType<typeof usePostHog> | null = null;

/**
 * Get the current PostHog instance
 * Used by error tracking in error boundary and React Query
 */
export function getPostHogInstance() {
  return posthogInstance;
}

/**
 * PostHog configuration from environment variables
 */
const posthogApiKey = process.env.EXPO_PUBLIC_POSTHOG_KEY;
const posthogHost = process.env.EXPO_PUBLIC_POSTHOG_HOST || 'https://app.posthog.com';
const sessionReplayEnabled =
  Platform.OS !== 'web' && process.env.EXPO_PUBLIC_POSTHOG_SESSION_REPLAY === 'true';
// Explicit kill-switch (e.g. local dev without analytics). Takes precedence
// over the API key so contributors can set it without clobbering their env.
const posthogDisabled = process.env.EXPO_PUBLIC_POSTHOG_DISABLED === 'true';
// A valid PostHog project key starts with `phc_` followed by a long random
// suffix. `.env.example` ships with the literal `phc_your_project_api_key_here`
// so contributors who forget to swap it shouldn't cause red-screen flushes.
const PHC_KEY_FORMAT = /^phc_[a-zA-Z0-9]{20,}$/;
const hasValidKey = typeof posthogApiKey === 'string' && PHC_KEY_FORMAT.test(posthogApiKey);

/**
 * Extract language and country from device locale
 *
 * @returns { language: string, country: string | undefined }
 */
function getLocaleInfo(): { language: string; country: string | undefined } {
  // Get the primary locale from device
  const locales = Localization.getLocales();
  const primaryLocale = locales[0];

  if (!primaryLocale) {
    return { language: 'en', country: undefined };
  }

  // Language code (e.g., 'en', 'pt', 'es')
  const language = primaryLocale.languageCode || 'en';

  // Country/region code (e.g., 'US', 'BR', 'ES')
  const country = primaryLocale.regionCode || undefined;

  return { language, country };
}

/**
 * PostHog Initializer - sets the module-level posthogInstance
 * This component must be rendered inside PostHogProvider
 *
 * Also handles:
 * - Registering platform super property (Task 4.6)
 * - Setting language and country user properties (Task 4.5)
 * - Setting is_registered: false for anonymous users (Task 4.6)
 * - Setting first_seen_at ($set_once) and last_seen_at ($set) (Time-Based Analytics Phase 1)
 */
function PostHogInitializer({ children }: { children: ReactNode }) {
  const posthog = usePostHog();
  const hasInitialized = useRef(false);

  // Set PostHog instance for React Query error tracking and client interceptors
  useEffect(() => {
    posthogInstance = posthog;
    setPostHogInstance(
      posthog as { captureException: (error: unknown, context?: unknown) => void }
    );

    return () => {
      posthogInstance = null;
      setPostHogInstance(null);
    };
  }, [posthog]);

  useEffect(() => (sessionReplayEnabled ? watchRecorder(posthog) : undefined), [posthog]);

  // Initialize analytics properties on first mount only (Task 4.5, 4.6)
  // This runs once per session, not on every re-render
  useEffect(() => {
    if (!posthog || hasInitialized.current) {
      return;
    }

    hasInitialized.current = true;

    // Register platform super property (Task 4.6)
    posthog.register({ platform: Platform.OS === 'web' ? 'web' : 'mobile' });

    // Get device locale information (Task 4.5)
    const { language, country } = getLocaleInfo();

    // Get current timestamp for session tracking (Time-Based Analytics Phase 1)
    const now = new Date().toISOString();

    // Set user properties for language, country, and time-based tracking
    // Uses both $set (updates existing) and $set_once (only sets if not already set)
    // - first_seen_at: Only set on first app launch (never overwritten)
    // - last_seen_at: Updated on every app session
    // - is_registered: false for anonymous users (Task 4.6)
    posthog.capture('$set', {
      $set_once: {
        first_seen_at: now, // Only sets if not already set (first app launch)
      },
      $set: {
        language_setting: language,
        ...(country && { country }),
        is_registered: false, // Will be updated to true on login/signup
        last_seen_at: now, // Updated on every session
      },
    });
  }, [posthog]);

  return <>{children}</>;
}

/**
 * Wraps children with PostHog provider if API key is available
 * Otherwise renders children directly (graceful degradation)
 */
export function AppPostHogProvider({ children }: { children: ReactNode }) {
  // Bail out when explicitly disabled or when the key isn't a valid PostHog
  // project key (e.g. the `.env.example` placeholder). Either path prevents
  // the SDK from POSTing with a bogus key and crashing on dev.
  if (posthogDisabled || !hasValidKey) {
    return <>{children}</>;
  }

  // Skip PostHog during SSR on web (AsyncStorage requires window/localStorage)
  if (Platform.OS === 'web' && typeof window === 'undefined') {
    return <>{children}</>;
  }

  return (
    <PostHogProvider
      apiKey={posthogApiKey}
      options={{
        host: posthogHost,
        // Session replay: enabled on native (screen recording), disabled on web
        // posthog-react-native uses native screen capture which doesn't apply to web.
        // For web session replay, consider adding posthog-js with rrweb-based DOM recording.
        enableSessionReplay: sessionReplayEnabled,
        captureAppLifecycleEvents: Platform.OS !== 'web',
        before_send: withoutInvitationCodes,
      }}
    >
      <PostHogInitializer>{children}</PostHogInitializer>
    </PostHogProvider>
  );
}
