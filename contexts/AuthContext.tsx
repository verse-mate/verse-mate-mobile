/**
 * Authentication Context
 *
 * Provides authentication state and methods throughout the app.
 * Handles login, signup, SSO login, logout, and session persistence.
 *
 * @see Task Group 4: Authentication Context and Hooks
 * @see Task Group 5: SSO Integration
 * @see Time-Based Analytics Spec - Phase 1: last_login_at user property
 */

import { timeLimitReached } from '@/lib/analytics/app-timings';
import { resolveApiBaseUrl } from '@/lib/api/base-url';
import {
  clearTokens,
  getAccessToken,
  setAccessToken,
} from '@/lib/auth/token-storage';
import { clearTokenCache } from '@/lib/api/client-interceptors';
import { analytics, AnalyticsEvent } from '@/lib/analytics';
import { setBadgeActivityOwner } from '@/lib/badges/activity';
import { setMemorizeOwner } from '@/lib/memorize/store';
import { backfillPreferredBibleVersion } from '@/hooks/use-bible-version';
import { syncWidgetStrings, syncWidgetUserId } from '@/hooks/use-shared-widget-prefs';
import { clearPlanReminders } from '@/lib/notifications/plan-reminders';
import { forgetCoachCaches } from '@/lib/coach/query-keys';
import { forgetPlanCaches } from '@/lib/reading-plans/query-keys';
import { unregisterPushOnLogout } from '@/lib/notifications/push-registration';
import {
  getAuthSession,
  postAuthLogin,
  postAuthLogout,
  postAuthSignup,
} from '@/src/api/generated/sdk.gen';
import type { GetAuthSessionResponse } from '@/src/api/generated/types.gen';
import {
  adoptKeptSyncQueue,
  forgetOfflineUserData,
  forgetReadingHistory,
} from '@/services/offline/forget-user-data';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ReactNode } from 'react';
import { Platform } from 'react-native';
import { createContext, useContext, useEffect, useLayoutEffect, useState } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import { usePostHog } from 'posthog-react-native';

const SERVER_SIGN_OUT_LIMIT_MS = 5000;
const CACHED_USER_KEY = 'versemate_cached_user';

function warnForgetFailure(error: unknown): void {
  console.warn('[Auth] Failed to forget the signed-out account data:', error);
}

function forgetLocalUserData(
  options?: Parameters<typeof forgetOfflineUserData>[0]
): Promise<void> {
  return forgetOfflineUserData(options).catch(warnForgetFailure);
}

async function forgetSignedOutAccount(keepQueueFor?: string): Promise<void> {
  await Promise.all([
    forgetLocalUserData({ keepQueueFor }),
    forgetReadingHistory().catch(warnForgetFailure),
  ]);
}

async function getCachedUser<T>(): Promise<T | null> {
  try {
    const stored = await AsyncStorage.getItem(CACHED_USER_KEY);
    return stored ? (JSON.parse(stored) as T) : null;
  } catch {
    return null;
  }
}

async function saveCachedUser(user: unknown): Promise<void> {
  try {
    await AsyncStorage.setItem(CACHED_USER_KEY, JSON.stringify(user));
  } catch {
    /* ignore cache write errors */
  }
}

export async function cacheAccountLanguage(userId: string, languageCode: string): Promise<void> {
  const cached = await getCachedUser<User>();
  if (cached?.id !== userId) return;
  await saveCachedUser({ ...cached, preferred_language: languageCode });
}

/**
 * User type from GetAuthSession response
 * Extended with SSO and profile picture fields
 */
export type User = GetAuthSessionResponse & {
  /**
   * Indicates if user has password auth (vs SSO-only)
   * @see sso-account-deletion-migration.md
   */
  hasPassword?: boolean;
  /**
   * Profile picture URL from SSO provider or uploaded
   * Backend returns as 'profile_picture_url' but mapped to 'imageSrc' for frontend consistency
   * @see profile-pictures-sso.md
   */
  imageSrc?: string;
  /**
   * Raw profile_picture_url from backend (in case both naming conventions exist)
   */
  profile_picture_url?: string;
};

/**
 * SSO Provider types
 */
export type SSOProvider = 'google' | 'apple';

/**
 * Authentication state interface
 */
export interface AuthState {
  /** Current authenticated user or null if not authenticated */
  user: User | null;
  /** Whether the user is currently authenticated */
  isAuthenticated: boolean;
  /** Whether the auth state is currently being loaded (initial restore) */
  isLoading: boolean;
}

/**
 * Authentication methods interface
 */
export interface AuthMethods {
  /**
   * Login with email and password
   * @param email - User email
   * @param password - User password
   * @throws Error if login fails
   */
  login(email: string, password: string): Promise<void>;

  /**
   * Sign up a new user
   * @param firstName - User's first name
   * @param lastName - User's last name
   * @param email - User email
   * @param password - User password
   * @throws Error if signup fails
   */
  signup(
    firstName: string,
    lastName: string,
    email: string,
    password: string,
  ): Promise<void>;

  /**
   * Login with SSO provider (Google or Apple)
   * @param provider - SSO provider ('google' or 'apple')
   * @param idToken - ID token from the SSO provider
   * @throws Error if SSO login fails
   */
  loginWithSSO(provider: SSOProvider, idToken: string): Promise<void>;

  /**
   * Logout the current user
   * Clears tokens and resets auth state
   */
  logout(): Promise<void>;

  /**
   * Restore session from stored tokens
   * Called automatically on app launch
   */
  restoreSession(): Promise<void>;
}

/**
 * Combined auth context value
 */
export type AuthContextValue = AuthState & AuthMethods;

// Create context with undefined default (will throw error if used outside provider)
const AuthContext = createContext<AuthContextValue | undefined>(undefined);

/**
 * AuthProvider Props
 */
interface AuthProviderProps {
  children: ReactNode;
}

/**
 * SSO API Response type
 */
interface SSOAuthResponse {
  accessToken: string;
  verified?: boolean;
  isNewUser?: boolean;
}

/**
 * SSO API Error response type
 */
interface SSOErrorResponse {
  message?: string;
  code?: string;
  provider?: string;
}

/**
 * Call SSO authentication endpoint
 * Since the endpoint may not be in the generated SDK yet, we call it directly
 */
async function postAuthSso(body: {
  provider: SSOProvider;
  token: string;
  platform: 'mobile' | 'web';
}): Promise<{ data?: SSOAuthResponse; error?: SSOErrorResponse }> {
  const baseUrl = resolveApiBaseUrl();

  try {
    const response = await fetch(`${baseUrl}/auth/sso`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    const data = await response.json();

    if (!response.ok) {
      return { error: data as SSOErrorResponse };
    }

    return { data: data as SSOAuthResponse };
  } catch (err) {
    return {
      error: {
        message: err instanceof Error ? err.message : 'Network error',
      },
    };
  }
}

/**
 * Authentication Provider Component
 *
 * Manages authentication state and provides auth methods to the entire app.
 * Automatically restores session on mount if tokens exist.
 */
export function AuthProvider({ children }: AuthProviderProps) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const queryClient = useContext(QueryClientContext);

  // Get PostHog instance for analytics
  const posthog = usePostHog();

  // Mirror the user's id into the widget container so the home-screen widget
  // shows this user's personal verse (PD-7); cleared on logout. Memoize the id
  // so the effect deps are a primitive (Biome react-hooks rule).
  //
  // Gated on `isLoading`: `user` is null on mount too, and writing that through
  // would clear the stored id on EVERY cold start, before restoreSession has
  // had a chance to resolve. The widget runs in its own headless process and
  // reads this key directly — a fetch landing in that window sends no `pid`, so
  // the backend serves the anonymous GLOBAL verse while the daily push (which
  // always has a real user id) serves the PERSONAL one. The pick is seeded
  // `${date}:${userId}`, so those are different verses by construction, not a
  // rounding error. Only a settled null — a genuinely logged-out user — clears.
  const widgetUserId = user?.id ?? null;
  useEffect(() => {
    if (isLoading) return;
    void syncWidgetUserId(widgetUserId);
    // Same alignment problem one layer over: the daily push renders in
    // `user.preferred_bible_version`, which is only written on change, so a
    // translation chosen before that sync existed never reached the server.
    if (widgetUserId) void backfillPreferredBibleVersion();
    // Mirror the resolved widget chrome for iOS, whose widget process cannot
    // reach the JS locale catalogs. Android reads them directly.
    void AsyncStorage.getItem('@versemate:preferred_language').then(syncWidgetStrings);
  }, [widgetUserId, isLoading]);

  useLayoutEffect(() => {
    setBadgeActivityOwner(widgetUserId);
    void setMemorizeOwner(widgetUserId);
  }, [widgetUserId]);

  /**
   * Fetch user session from backend and cache the result for offline use.
   * Throws the raw SDK error so callers can distinguish network vs auth failures.
   */
  const fetchUserSession = async (): Promise<User> => {
    const { data, error, response } = await getAuthSession();

    if (error || !data) {
      const failure =
        error && typeof error === 'object' ? error : new Error('Failed to fetch user session');
      throw Object.assign(failure, { status: response?.status });
    }

    const user = data as User;
    await saveCachedUser(user);
    return user;
  };

  const settleKeptSyncQueue = (userId: string) =>
    adoptKeptSyncQueue(userId).catch((error) =>
      console.warn('[Auth] Could not read whose changes are kept on this phone:', error)
    );

  const startSession = async (accessToken: string): Promise<User> => {
    await forgetLocalUserData({ keepRecordedOwnersQueue: true });
    await AsyncStorage.removeItem(CACHED_USER_KEY);
    await setAccessToken(accessToken);
    try {
      const account = await fetchUserSession();
      await settleKeptSyncQueue(account.id);
      return account;
    } catch (error) {
      clearTokenCache();
      await clearTokens().catch(warnForgetFailure);
      throw error;
    }
  };

  /**
   * Login method implementation
   * Sets last_login_at timestamp for time-based analytics tracking
   */
  const login = async (email: string, password: string): Promise<void> => {
    const { data, error } = await postAuthLogin({
      body: { email, password },
    });

    if (error || !data) {
      // Check for SSO-only account error
      const errorMessage = error?.message || 'Login failed';
      console.error('Login failed:', errorMessage);
      throw new Error(errorMessage);
    }

    const userSession = await startSession(data.accessToken);
    forgetPlanCaches(queryClient);
    setUser(userSession);

    // Identify user in PostHog
    posthog?.identify(userSession.id, {
      email: userSession.email,
      firstName: userSession.firstName,
      lastName: userSession.lastName,
    });

    // Track analytics: identify with account_type, last_login_at, and fire LOGIN_COMPLETED event
    // last_login_at is set here (new login) but NOT on restoreSession() (Time-Based Analytics Phase 1)
    analytics.identify(userSession.id, {
      email: userSession.email,
      firstName: userSession.firstName,
      lastName: userSession.lastName,
      account_type: 'email',
      is_registered: true,
      last_login_at: new Date().toISOString(),
    });
    analytics.track(AnalyticsEvent.LOGIN_COMPLETED, { method: 'email' });
  };

  /**
   * Signup method implementation
   */
  const signup = async (
    firstName: string,
    lastName: string,
    email: string,
    password: string,
  ): Promise<void> => {
    const { data, error } = await postAuthSignup({
      body: { firstName, lastName, email, password },
    });

    if (error || !data) {
      console.error('Signup failed:', error?.message || error);
      throw new Error(error?.message || 'Signup failed');
    }

    const userSession = await startSession(data.accessToken);
    forgetPlanCaches(queryClient);
    setUser(userSession);

    // Identify user in PostHog
    posthog?.identify(userSession.id, {
      email: userSession.email,
      firstName: userSession.firstName,
      lastName: userSession.lastName,
    });

    // Track analytics: identify with account_type and fire SIGNUP_COMPLETED event
    analytics.identify(userSession.id, {
      email: userSession.email,
      firstName: userSession.firstName,
      lastName: userSession.lastName,
      account_type: 'email',
      is_registered: true,
    });
    analytics.track(AnalyticsEvent.SIGNUP_COMPLETED, { method: 'email' });
  };

  /**
   * SSO Login method implementation
   * Sets last_login_at timestamp for time-based analytics tracking
   */
  const loginWithSSO = async (
    provider: SSOProvider,
    idToken: string,
  ): Promise<void> => {
    const { data, error } = await postAuthSso({
      provider,
      token: idToken,
      platform: Platform.OS === 'web' ? 'web' : 'mobile',
    });

    if (error || !data) {
      // Handle SSO-specific error codes
      if (error?.code === 'SSO_ACCOUNT_NO_PASSWORD') {
        const providerName = provider === 'google' ? 'Google' : 'Apple';
        throw new Error(
          `This account uses ${providerName} Sign-In. Please use that method to log in.`,
        );
      }

      console.error('SSO login failed:', error?.message || error);
      throw new Error(error?.message || 'SSO login failed');
    }

    const userSession = await startSession(data.accessToken);
    forgetPlanCaches(queryClient);
    setUser(userSession);

    // Identify user in PostHog with SSO provider info
    posthog?.identify(userSession.id, {
      email: userSession.email,
      firstName: userSession.firstName,
      lastName: userSession.lastName,
      ssoProvider: provider,
    });

    // Track analytics: identify with account_type, last_login_at, and fire appropriate event
    // last_login_at is set here (new login) but NOT on restoreSession() (Time-Based Analytics Phase 1)
    analytics.identify(userSession.id, {
      email: userSession.email,
      firstName: userSession.firstName,
      lastName: userSession.lastName,
      account_type: provider,
      is_registered: true,
      last_login_at: new Date().toISOString(),
    });

    // For SSO, we track LOGIN_COMPLETED. If backend indicates new user, also track SIGNUP_COMPLETED
    if (data.isNewUser) {
      analytics.track(AnalyticsEvent.SIGNUP_COMPLETED, { method: provider });
    }
    analytics.track(AnalyticsEvent.LOGIN_COMPLETED, { method: provider });
  };

  /**
   * Logout method implementation
   */
  const logout = async (): Promise<void> => {
    // Track analytics: fire LOGOUT event before resetting identity
    analytics.track(AnalyticsEvent.LOGOUT, {});

    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const signOutOnServer = async () => {
      await unregisterPushOnLogout().catch(() => {});
      await postAuthLogout({ signal: abort.signal });
    };
    await Promise.race([
      signOutOnServer().catch(() => {}),
      new Promise<void>((resolve) => {
        timer = setTimeout(() => {
          abort.abort(timeLimitReached());
          resolve();
        }, SERVER_SIGN_OUT_LIMIT_MS);
      }),
    ]);
    clearTimeout(timer);

    await AsyncStorage.removeItem(CACHED_USER_KEY).catch(warnForgetFailure);
    clearTokenCache();
    await clearTokens();
    await clearPlanReminders().catch(() => {});
    await forgetSignedOutAccount();
    forgetPlanCaches(queryClient);
    forgetCoachCaches(queryClient);

    // Reset PostHog identity
    posthog?.reset();

    // Reset state
    setBadgeActivityOwner(null);
    void setMemorizeOwner(null);
    setUser(null);
  };

  /**
   * Restore session method implementation.
   * When offline, falls back to the locally-cached user profile so the user
   * remains authenticated without a network round-trip.
   * Note: Does NOT set last_login_at — session restore is not a new login.
   */
  const forgetSession = async () => {
    const expiredAccount = await getCachedUser<User>();
    await AsyncStorage.removeItem(CACHED_USER_KEY).catch(warnForgetFailure);
    clearTokenCache();
    await clearTokens();
    await clearPlanReminders().catch(() => {});
    await forgetSignedOutAccount(expiredAccount?.id);
    forgetPlanCaches(queryClient);
    forgetCoachCaches(queryClient);
    setBadgeActivityOwner(null);
    void setMemorizeOwner(null);
    setUser(null);
  };

  const restoreSession = async (): Promise<void> => {
    try {
      setIsLoading(true);

      // Check for existing access token (D-005: access token IS the persistent session)
      const accessToken = await getAccessToken();

      if (!accessToken) {
        void forgetLocalUserData({ keepRecordedOwnersQueue: true });
        await AsyncStorage.removeItem(CACHED_USER_KEY).catch(warnForgetFailure);
        return;
      }

      // Attempt to fetch a fresh session from the API.
      // On network failure fall back to the cached profile; on auth failure clear tokens.
      let userSession: User;

      // In e2e-test builds, skip the API call entirely and use a test user.
      // The seed-auth-tokens.sh script sets this flag alongside the tokens.
      const e2eFlag = await AsyncStorage.getItem('versemate_e2e_mode');

      // Write diagnostic BEFORE the e2e check so we can see the flag value
      await AsyncStorage.setItem('versemate_e2e_diagnostic',
        `flag=${String(e2eFlag)},tokens=${accessToken ? 'yes' : 'no'},time=${Date.now()}`);

      if (e2eFlag === 'true') {
        // Use cached user if available, otherwise create a minimal test user.
        // Skip proactive refresh, PostHog, and analytics — just set the user
        // and return immediately to avoid any possible failure in those paths.
        const cached = await getCachedUser<User>();
        const testUser = cached ?? ({
          id: 'e2e-test-user',
          email: 'e2e@versemate.org',
          firstName: 'E2E',
          lastName: 'Test',
        } as User);
        await AsyncStorage.setItem('versemate_e2e_diagnostic',
          `e2e_path_taken,cached=${cached ? 'yes' : 'no'},time=${Date.now()}`);
        setUser(testUser);
        return;
      }

      try {
        userSession = await fetchUserSession();
      } catch (sessionError) {
          const status = (sessionError as { status?: number } | null)?.status;
          if (status === 401 || status === 403) {
            console.error('Failed to restore session:', sessionError);
            await forgetSession();
            return;
          }
          const cached = await getCachedUser<User>();
          if (!cached) {
            console.error('Failed to restore session (no cache):', sessionError);
            return;
          }
          userSession = cached;
      }

      await settleKeptSyncQueue(userSession.id);
      setUser(userSession);

      // Identify user in PostHog after session restore
      posthog?.identify(userSession.id, {
        email: userSession.email,
        firstName: userSession.firstName,
        lastName: userSession.lastName,
      });

      // Track analytics: identify user on session restore (no LOGIN event - just restoring existing session)
      // Note: last_login_at is intentionally NOT set here (Time-Based Analytics Phase 1)
      analytics.identify(userSession.id, {
        email: userSession.email,
        firstName: userSession.firstName,
        lastName: userSession.lastName,
        is_registered: true,
      });
    } catch (error) {
      console.error('Failed to restore session:', error);
      await forgetSession();
    } finally {
      setIsLoading(false);
    }
  };

  // refreshTokens() removed per D-005 — access token IS the persistent
  // session token (90-day TTL); backend Redis cache validates every token
  // so server-side logout immediately revokes regardless of JWT expiry.

  // Restore session on mount
  useEffect(() => {
    restoreSession();
  }, []);

  const value: AuthContextValue = {
    user,
    isAuthenticated: user !== null,
    isLoading,
    login,
    signup,
    loginWithSSO,
    logout,
    restoreSession,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/**
 * Hook to access auth context
 *
 * @throws Error if used outside AuthProvider
 * @returns Auth context value with state and methods
 */
/**
 * Auth state if a provider is present, otherwise null — for components that
 * only need to know whether to offer a sign-in prompt, and must not take a
 * screen down when rendered outside the provider (notably in tests).
 */
export function useOptionalAuth(): AuthContextValue | null {
  return useContext(AuthContext) ?? null;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);

  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }

  return context;
}
