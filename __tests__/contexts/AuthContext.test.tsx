/**
 * AuthContext Tests
 *
 * Focused tests for authentication context functionality.
 * Tests only critical behaviors: login, logout, session restore.
 *
 * Limit: 2-8 highly focused tests maximum
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { clearTokenCache } from '@/lib/api/client-interceptors';
import * as tokenStorage from '@/lib/auth/token-storage';
import {
  BADGE_ACTIVITY_KEY,
  BADGE_GUEST_KEY,
  BADGE_SERVER_KEY,
  recordWordLookup,
  resetBadgeActivity,
} from '@/lib/badges/activity';
import { clearPlanReminders } from '@/lib/notifications/plan-reminders';
import { stopFriendsNoticesOf } from '@/lib/notifications/push-registration';
import { planKeys } from '@/lib/reading-plans/query-keys';
import {
  adoptKeptSyncQueue,
  forgetOfflineUserData,
  forgetReadingHistory,
} from '@/services/offline/forget-user-data';
import {
  getAuthSession,
  postAuthLogin,
  postAuthLogout,
  postAuthSignup,
} from '@/src/api/generated/sdk.gen';
import { badgeActivityOnServer } from '../mocks/handlers/badge-activity.handlers';

// Mock dependencies
jest.mock('@/lib/auth/token-storage');
jest.mock('@/lib/api/client-interceptors', () => ({
  ...jest.requireActual('@/lib/api/client-interceptors'),
  clearTokenCache: jest.fn(),
}));
jest.mock('@/src/api/generated/sdk.gen');
jest.mock('@/lib/notifications/plan-reminders', () => ({
  clearPlanReminders: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('@/lib/notifications/push-registration', () => ({
  unregisterPushOnLogout: jest.fn().mockResolvedValue(undefined),
  stopFriendsNoticesOf: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('@/services/offline/forget-user-data', () => ({
  forgetOfflineUserData: jest.fn().mockResolvedValue(undefined),
  forgetReadingHistory: jest.fn().mockResolvedValue(undefined),
  adoptKeptSyncQueue: jest.fn().mockResolvedValue(undefined),
}));

const mockTokenStorage = tokenStorage as jest.Mocked<typeof tokenStorage>;
const mockGetAuthSession = getAuthSession as jest.MockedFunction<typeof getAuthSession>;
const mockPostAuthLogin = postAuthLogin as jest.MockedFunction<typeof postAuthLogin>;
const mockPostAuthSignup = postAuthSignup as jest.MockedFunction<typeof postAuthSignup>;
const mockPostAuthLogout = postAuthLogout as jest.MockedFunction<typeof postAuthLogout>;

describe('AuthContext', () => {
  let queryClient: QueryClient;

  beforeEach(async () => {
    await AsyncStorage.clear();
    resetBadgeActivity();
    // Create a new QueryClient for each test
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });

    // Reset all mocks
    jest.clearAllMocks();
    mockPostAuthLogin.mockReset();
    mockPostAuthSignup.mockReset();
    mockGetAuthSession.mockReset();
    mockTokenStorage.getAccessToken.mockReset();
    mockTokenStorage.setAccessToken.mockReset();
    mockTokenStorage.clearTokens.mockReset();

    // Default mock implementations
    mockTokenStorage.getAccessToken.mockResolvedValue(null);
    mockTokenStorage.setAccessToken.mockResolvedValue(undefined);
    mockTokenStorage.clearTokens.mockResolvedValue(undefined);
  });

  const createWrapper = () => {
    const Wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>
        <AuthProvider>{children}</AuthProvider>
      </QueryClientProvider>
    );
    return Wrapper;
  };

  // Test 1: Initial state should be unauthenticated with loading false
  it('should initialize with unauthenticated state', async () => {
    const { result } = renderHook(() => useAuth(), { wrapper: createWrapper() });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.isAuthenticated).toBe(false);
    expect(result.current.user).toBeNull();
  });

  // Test 2: Login should store tokens, fetch user session, and update state
  it('should authenticate user on successful login', async () => {
    const mockTokens = {
      accessToken: 'mock-access-token',
      verified: true,
    };

    const mockUser = {
      id: '123',
      email: 'test@example.com',
      firstName: 'Test',
      lastName: 'User',
      is_admin: false,
      preferred_language: 'en',
      imageSrc: null,
      hasPassword: true,
      pendingEmail: null,
    };

    mockPostAuthLogin.mockResolvedValue({
      data: mockTokens,
      error: undefined,
      request: {} as Request,
      response: {} as Response,
    });

    mockGetAuthSession.mockResolvedValue({
      data: mockUser,
      error: undefined,
      request: {} as Request,
      response: {} as Response,
    });

    const { result } = renderHook(() => useAuth(), { wrapper: createWrapper() });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    // Perform login
    await result.current.login('test@example.com', 'password123');

    // Verify tokens were stored
    expect(mockTokenStorage.setAccessToken).toHaveBeenCalledWith('mock-access-token');

    // Verify proactive refresh was setup

    // Verify state was updated
    await waitFor(() => {
      expect(result.current.isAuthenticated).toBe(true);
      expect(result.current.user).toEqual(mockUser);
    });
  });

  // Test 3: Signup should store tokens, fetch user session, and update state
  it('should authenticate user on successful signup', async () => {
    const mockTokens = {
      accessToken: 'mock-access-token',
      verified: false,
    };

    const mockUser = {
      id: '456',
      email: 'newuser@example.com',
      firstName: 'New',
      lastName: 'User',
      is_admin: false,
      preferred_language: 'en',
      imageSrc: null,
      hasPassword: true,
      pendingEmail: null,
    };

    mockPostAuthSignup.mockResolvedValue({
      data: mockTokens,
      error: undefined,
      request: {} as Request,
      response: {} as Response,
    });

    mockGetAuthSession.mockResolvedValue({
      data: mockUser,
      error: undefined,
      request: {} as Request,
      response: {} as Response,
    });

    const { result } = renderHook(() => useAuth(), { wrapper: createWrapper() });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    (forgetOfflineUserData as jest.Mock).mockClear();
    await result.current.signup('New', 'User', 'newuser@example.com', 'password123');

    expect(forgetOfflineUserData).toHaveBeenCalledTimes(1);
    expect((forgetOfflineUserData as jest.Mock).mock.invocationCallOrder[0]).toBeLessThan(
      mockTokenStorage.setAccessToken.mock.invocationCallOrder[0]
    );

    // Verify tokens were stored
    expect(mockTokenStorage.setAccessToken).toHaveBeenCalledWith('mock-access-token');

    // Verify proactive refresh was setup

    // Verify state was updated
    await waitFor(() => {
      expect(result.current.isAuthenticated).toBe(true);
      expect(result.current.user).toEqual(mockUser);
    });
  });

  // Test 4: Logout should clear tokens and reset state
  it('should clear auth state on logout', async () => {
    const mockTokens = {
      accessToken: 'mock-access-token',
      verified: true,
    };

    const mockUser = {
      id: '123',
      email: 'test@example.com',
      firstName: 'Test',
      lastName: 'User',
      is_admin: false,
      preferred_language: 'en',
      imageSrc: null,
      hasPassword: true,
      pendingEmail: null,
    };

    mockPostAuthLogin.mockResolvedValue({
      data: mockTokens,
      error: undefined,
      request: {} as Request,
      response: {} as Response,
    });

    mockGetAuthSession.mockResolvedValue({
      data: mockUser,
      error: undefined,
      request: {} as Request,
      response: {} as Response,
    });

    const { result } = renderHook(() => useAuth(), { wrapper: createWrapper() });

    // Login first
    await result.current.login('test@example.com', 'password123');

    await waitFor(() => {
      expect(result.current.isAuthenticated).toBe(true);
    });

    await recordWordLookup('H0776');
    await AsyncStorage.setItem(`${BADGE_SERVER_KEY}:123`, '{"wordsLookedUp":["G0001"]}');
    jest.mocked(clearPlanReminders).mockImplementationOnce(async () => {
      await recordWordLookup('H0216');
    });
    (forgetOfflineUserData as jest.Mock).mockClear();
    await result.current.logout();

    await recordWordLookup('G0026');
    expect(JSON.parse((await AsyncStorage.getItem(`${BADGE_ACTIVITY_KEY}:123`)) ?? '{}')).toEqual(
      expect.objectContaining({ wordsLookedUp: ['H0776', 'H0216'] })
    );
    expect(JSON.parse((await AsyncStorage.getItem(BADGE_GUEST_KEY)) ?? '{}')).toEqual(
      expect.objectContaining({ wordsLookedUp: ['G0026'] })
    );
    expect(await AsyncStorage.getItem(`${BADGE_SERVER_KEY}:123`)).toBeNull();

    expect(mockPostAuthLogout).toHaveBeenCalledTimes(1);
    expect(mockPostAuthLogout.mock.invocationCallOrder[0]).toBeLessThan(
      mockTokenStorage.clearTokens.mock.invocationCallOrder[0]
    );
    expect(mockTokenStorage.clearTokens).toHaveBeenCalled();
    expect(clearPlanReminders).toHaveBeenCalledTimes(1);
    expect(forgetOfflineUserData).toHaveBeenCalledTimes(1);
    expect(forgetOfflineUserData).toHaveBeenCalledWith({ keepQueueFor: undefined });
    expect(forgetReadingHistory).toHaveBeenCalledTimes(1);

    // Verify state was reset
    await waitFor(() => {
      expect(result.current.isAuthenticated).toBe(false);
      expect(result.current.user).toBeNull();
    });
  });

  it('drops the cached reading plans when an account signs in and when it signs out', async () => {
    const user = {
      id: '123',
      email: 'test@example.com',
      firstName: 'Test',
      lastName: 'User',
      is_admin: false,
      preferred_language: 'en',
      imageSrc: null,
      hasPassword: true,
      pendingEmail: null,
    };
    mockPostAuthLogin.mockResolvedValue({
      data: { accessToken: 'token', verified: true },
      error: undefined,
      request: {} as Request,
      response: {} as Response,
    });
    mockGetAuthSession.mockResolvedValue({
      data: user,
      error: undefined,
      request: {} as Request,
      response: {} as Response,
    });
    const earlier = planKeys.list('someone-else', '2026-12-08');
    queryClient.setQueryData(earlier, { active: [] });
    const { result } = renderHook(() => useAuth(), { wrapper: createWrapper() });

    await act(() => result.current.login('test@example.com', 'password123'));
    expect(queryClient.getQueryData(earlier)).toBeUndefined();

    const mine = planKeys.list(user.id, '2026-12-08');
    queryClient.setQueryData(mine, { active: [] });
    await act(() => result.current.logout());
    expect(queryClient.getQueryData(mine)).toBeUndefined();
  });

  it('signs out locally even when the server logout fails', async () => {
    mockTokenStorage.getAccessToken.mockResolvedValue('stored-token');
    mockGetAuthSession.mockResolvedValue({
      data: {
        id: '123',
        email: 'test@example.com',
        firstName: 'Test',
        lastName: 'User',
        is_admin: false,
        preferred_language: 'en',
        imageSrc: null,
        hasPassword: true,
        pendingEmail: null,
      },
      error: undefined,
      request: {} as Request,
      response: {} as Response,
    });
    mockPostAuthLogout.mockRejectedValue(new TypeError('Network request failed'));

    const { result } = renderHook(() => useAuth(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isAuthenticated).toBe(true));

    await act(async () => {
      await result.current.logout();
    });

    expect(mockTokenStorage.clearTokens).toHaveBeenCalled();
    expect(result.current.isAuthenticated).toBe(false);
  });

  it('signs out locally when the server logout never answers', async () => {
    mockTokenStorage.getAccessToken.mockResolvedValue('stored-token');
    mockGetAuthSession.mockResolvedValue({
      data: {
        id: '123',
        email: 'test@example.com',
        firstName: 'Test',
        lastName: 'User',
        is_admin: false,
        preferred_language: 'en',
        imageSrc: null,
        hasPassword: true,
        pendingEmail: null,
      },
      error: undefined,
      request: {} as Request,
      response: {} as Response,
    });
    mockPostAuthLogout.mockReturnValue(new Promise(() => {}) as never);

    const { result } = renderHook(() => useAuth(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isAuthenticated).toBe(true));

    jest.useFakeTimers();
    try {
      let done = false;
      act(() => {
        result.current.logout().then(() => {
          done = true;
        });
      });
      await act(async () => {
        await jest.advanceTimersByTimeAsync(5000);
      });
      expect(done).toBe(true);
      expect(mockTokenStorage.clearTokens).toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  // Test 5: Session restore should fetch user when tokens exist
  it('should restore session when tokens exist', async () => {
    const mockUser = {
      id: '789',
      email: 'existing@example.com',
      firstName: 'Existing',
      lastName: 'User',
      is_admin: false,
      preferred_language: 'en',
      imageSrc: null,
      hasPassword: true,
      pendingEmail: null,
    };

    // Mock existing token
    mockTokenStorage.getAccessToken.mockResolvedValue('existing-access-token');

    mockGetAuthSession.mockResolvedValue({
      data: mockUser,
      error: undefined,
      request: {} as Request,
      response: {} as Response,
    });

    const { result } = renderHook(() => useAuth(), { wrapper: createWrapper() });

    // Wait for session restoration
    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    // Verify proactive refresh was setup

    // Verify state was restored
    expect(result.current.isAuthenticated).toBe(true);
    expect(result.current.user).toEqual(mockUser);
    expect(forgetOfflineUserData).not.toHaveBeenCalled();
    expect(forgetReadingHistory).not.toHaveBeenCalled();
  });

  it('restores the pending email from the cached user while offline, and clears it at the next load', async () => {
    const sessionUser = {
      id: '789',
      email: 'existing@example.com',
      firstName: 'Existing',
      lastName: 'User',
      is_admin: false,
      preferred_language: 'en',
      imageSrc: null,
      hasPassword: true,
      pendingEmail: 'new@example.com',
    };
    mockTokenStorage.getAccessToken.mockResolvedValue('existing-access-token');
    mockGetAuthSession.mockResolvedValueOnce({
      data: sessionUser,
      error: undefined,
      request: {} as Request,
      response: {} as Response,
    });
    const online = renderHook(() => useAuth(), { wrapper: createWrapper() });
    await waitFor(() => expect(online.result.current.user?.pendingEmail).toBe('new@example.com'));
    online.unmount();

    mockGetAuthSession.mockRejectedValueOnce(new TypeError('Network request failed'));
    const { result } = renderHook(() => useAuth(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.user?.pendingEmail).toBe('new@example.com');

    mockGetAuthSession.mockResolvedValueOnce({
      data: { ...sessionUser, pendingEmail: null },
      error: undefined,
      request: {} as Request,
      response: {} as Response,
    });
    await act(async () => {
      await result.current.restoreSession();
    });
    expect(result.current.user?.pendingEmail).toBeNull();
  });

  it('forgets the cached user when the session is refused', async () => {
    mockTokenStorage.getAccessToken.mockResolvedValue('revoked-access-token');
    await AsyncStorage.setItem(
      'versemate_cached_user',
      JSON.stringify({ id: '1', pendingEmail: 'a@example.com' })
    );
    await AsyncStorage.setItem(`${BADGE_ACTIVITY_KEY}:1`, '{"wordsLookedUp":["H0776"]}');
    mockGetAuthSession.mockResolvedValueOnce({
      data: undefined,
      error: { message: 'Unauthorized' },
      request: {} as Request,
      response: { status: 401 } as Response,
    } as never);
    const { result } = renderHook(() => useAuth(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(await AsyncStorage.getItem('versemate_cached_user')).toBeNull();
    await recordWordLookup('G0026');
    expect(await AsyncStorage.getItem(`${BADGE_ACTIVITY_KEY}:1`)).toBe(
      '{"wordsLookedUp":["H0776"]}'
    );
    expect(mockTokenStorage.clearTokens).toHaveBeenCalled();
    expect(clearPlanReminders).toHaveBeenCalledTimes(1);
    expect(forgetOfflineUserData).toHaveBeenCalledTimes(1);
    expect(forgetOfflineUserData).toHaveBeenCalledWith({ keepQueueFor: '1' });
  });

  it('forgets everything, queue included, when a refused session left no cached user', async () => {
    mockTokenStorage.getAccessToken.mockResolvedValue('revoked-access-token');
    mockGetAuthSession.mockResolvedValueOnce({
      data: undefined,
      error: { message: 'Unauthorized' },
      request: {} as Request,
      response: { status: 401 } as Response,
    } as never);
    const { result } = renderHook(() => useAuth(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(forgetOfflineUserData).toHaveBeenCalledWith({ keepQueueFor: undefined });
  });

  it('signs out a signed-in user whose session is refused at a later load', async () => {
    mockTokenStorage.getAccessToken.mockResolvedValue('access-token');
    mockGetAuthSession.mockResolvedValueOnce({
      data: { id: '1', email: 'a@example.com', pendingEmail: null },
      error: undefined,
      request: {} as Request,
      response: { status: 200 } as Response,
    } as never);
    const { result } = renderHook(() => useAuth(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isAuthenticated).toBe(true));
    await recordWordLookup('H0776');
    jest.mocked(clearPlanReminders).mockImplementationOnce(async () => {
      await recordWordLookup('H0216');
    });
    mockGetAuthSession.mockResolvedValueOnce({
      data: undefined,
      error: { message: 'Bearer token not in redis' },
      request: {} as Request,
      response: { status: 401 } as Response,
    } as never);
    await act(async () => {
      await result.current.restoreSession();
    });
    expect(result.current.isAuthenticated).toBe(false);
    expect(stopFriendsNoticesOf).toHaveBeenCalledWith('1');
    await recordWordLookup('G0026');
    const pending = JSON.parse((await AsyncStorage.getItem(`${BADGE_ACTIVITY_KEY}:1`)) ?? '{}');
    const accountWords = [
      ...(pending.wordsLookedUp ?? []),
      ...badgeActivityOnServer('access-token').words_looked_up,
    ];
    expect(accountWords).toEqual(expect.arrayContaining(['H0776', 'H0216']));
    expect(accountWords).not.toContain('G0026');
    expect(await AsyncStorage.getItem(`${BADGE_SERVER_KEY}:1`)).toBeNull();
  });

  it('keeps the session through a server error', async () => {
    mockTokenStorage.getAccessToken.mockResolvedValue('access-token');
    mockGetAuthSession.mockResolvedValueOnce({
      data: { id: '1', email: 'a@example.com', pendingEmail: null },
      error: undefined,
      request: {} as Request,
      response: { status: 200 } as Response,
    } as never);
    const { result } = renderHook(() => useAuth(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isAuthenticated).toBe(true));
    mockGetAuthSession.mockResolvedValueOnce({
      data: undefined,
      error: { message: 'Bad Gateway' },
      request: {} as Request,
      response: { status: 502 } as Response,
    } as never);
    await act(async () => {
      await result.current.restoreSession();
    });
    expect(result.current.isAuthenticated).toBe(true);
    expect(mockTokenStorage.clearTokens).not.toHaveBeenCalled();
    expect(forgetOfflineUserData).not.toHaveBeenCalled();
  });

  it('forgets offline user data left by an earlier account when a new account signs in', async () => {
    mockPostAuthLogin.mockResolvedValue({
      data: { accessToken: 'access-token', verified: true },
      error: undefined,
      request: {} as Request,
      response: {} as Response,
    });
    mockGetAuthSession.mockResolvedValue({
      data: { id: '2', email: 'b@example.com', pendingEmail: null },
      error: undefined,
      request: {} as Request,
      response: {} as Response,
    } as never);
    const { result } = renderHook(() => useAuth(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    (forgetOfflineUserData as jest.Mock).mockClear();

    await act(async () => {
      await result.current.login('b@example.com', 'password123');
    });

    expect(forgetOfflineUserData).toHaveBeenCalledTimes(1);
    expect(forgetOfflineUserData).toHaveBeenCalledWith({ keepRecordedOwnersQueue: true });
    expect((forgetOfflineUserData as jest.Mock).mock.invocationCallOrder[0]).toBeLessThan(
      mockTokenStorage.setAccessToken.mock.invocationCallOrder[0]
    );
    expect(adoptKeptSyncQueue).toHaveBeenCalledWith('2');
    expect(result.current.user?.id).toBe('2');
  });

  it('keeps the phone data and signs in when it cannot read whose changes are kept', async () => {
    mockPostAuthLogin.mockResolvedValue({
      data: { accessToken: 'access-token', verified: true },
      error: undefined,
      request: {} as Request,
      response: {} as Response,
    });
    mockGetAuthSession.mockResolvedValue({
      data: { id: '2', email: 'b@example.com', pendingEmail: null },
      error: undefined,
      request: {} as Request,
      response: {} as Response,
    } as never);
    const { result } = renderHook(() => useAuth(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    (forgetOfflineUserData as jest.Mock).mockClear();
    (adoptKeptSyncQueue as jest.Mock).mockRejectedValueOnce(new Error('database is locked'));
    jest.spyOn(console, 'warn').mockImplementation(() => {});

    await act(async () => {
      await result.current.login('b@example.com', 'password123');
    });

    expect(forgetOfflineUserData).toHaveBeenCalledTimes(1);
    expect(forgetOfflineUserData).toHaveBeenCalledWith({ keepRecordedOwnersQueue: true });
    expect(result.current.user?.id).toBe('2');
  });

  it('settles a queue kept for an earlier session when a stored session is restored', async () => {
    mockTokenStorage.getAccessToken.mockResolvedValue('existing-access-token');
    mockGetAuthSession.mockResolvedValue({
      data: { id: '789', email: 'existing@example.com', pendingEmail: null },
      error: undefined,
      request: {} as Request,
      response: {} as Response,
    } as never);

    const { result } = renderHook(() => useAuth(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(adoptKeptSyncQueue).toHaveBeenCalledWith('789');
    expect(result.current.user?.id).toBe('789');
  });

  it('settles a queue kept for an earlier session when a stored session is restored offline', async () => {
    mockTokenStorage.getAccessToken.mockResolvedValue('existing-access-token');
    mockGetAuthSession.mockResolvedValueOnce({
      data: { id: '789', email: 'existing@example.com', pendingEmail: null },
      error: undefined,
      request: {} as Request,
      response: {} as Response,
    } as never);
    const online = renderHook(() => useAuth(), { wrapper: createWrapper() });
    await waitFor(() => expect(online.result.current.user?.id).toBe('789'));
    online.unmount();
    (adoptKeptSyncQueue as jest.Mock).mockClear();

    mockGetAuthSession.mockRejectedValueOnce(new TypeError('Network request failed'));
    const { result } = renderHook(() => useAuth(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(adoptKeptSyncQueue).toHaveBeenCalledWith('789');
    expect(result.current.user?.id).toBe('789');
  });

  it('forgets offline user data left by an earlier account before an SSO sign in stores its token', async () => {
    const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ accessToken: 'sso-access-token' }),
    } as Response);
    mockGetAuthSession.mockResolvedValue({
      data: { id: '3', email: 'c@example.com', pendingEmail: null },
      error: undefined,
      request: {} as Request,
      response: {} as Response,
    } as never);
    const { result } = renderHook(() => useAuth(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    (forgetOfflineUserData as jest.Mock).mockClear();

    await act(async () => {
      await result.current.loginWithSSO('google', 'id-token');
    });

    expect(mockTokenStorage.setAccessToken).toHaveBeenCalledWith('sso-access-token');
    expect(forgetOfflineUserData).toHaveBeenCalledTimes(1);
    expect((forgetOfflineUserData as jest.Mock).mock.invocationCallOrder[0]).toBeLessThan(
      mockTokenStorage.setAccessToken.mock.invocationCallOrder[0]
    );
    expect(result.current.user?.id).toBe('3');
    fetchSpy.mockRestore();
  });

  it('still signs out when the offline user data cannot be forgotten', async () => {
    mockTokenStorage.getAccessToken.mockResolvedValue('access-token');
    mockGetAuthSession.mockResolvedValueOnce({
      data: { id: '1', email: 'a@example.com', pendingEmail: null },
      error: undefined,
      request: {} as Request,
      response: { status: 200 } as Response,
    } as never);
    const { result } = renderHook(() => useAuth(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isAuthenticated).toBe(true));
    mockPostAuthLogout.mockResolvedValue({} as never);
    (forgetOfflineUserData as jest.Mock).mockRejectedValueOnce(new Error('database is locked'));
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    await act(async () => {
      await result.current.logout();
    });

    expect(result.current.isAuthenticated).toBe(false);
    expect(mockTokenStorage.clearTokens).toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(
      '[Auth] Failed to forget the signed-out account data:',
      expect.any(Error)
    );
    warn.mockRestore();
  });

  it('still signs out when the reading history cannot be forgotten', async () => {
    mockTokenStorage.getAccessToken.mockResolvedValue('access-token');
    mockGetAuthSession.mockResolvedValueOnce({
      data: { id: '1', email: 'a@example.com', pendingEmail: null },
      error: undefined,
      request: {} as Request,
      response: { status: 200 } as Response,
    } as never);
    const { result } = renderHook(() => useAuth(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isAuthenticated).toBe(true));
    mockPostAuthLogout.mockResolvedValue({} as never);
    (forgetReadingHistory as jest.Mock).mockRejectedValueOnce(new Error('storage unavailable'));
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    await act(async () => {
      await result.current.logout();
    });

    expect(result.current.isAuthenticated).toBe(false);
    warn.mockRestore();
  });

  it.each(['sign out', 'refused session'])(
    'removes the cached profile before the token at a %s',
    async (path) => {
      mockTokenStorage.getAccessToken.mockResolvedValue('access-token');
      mockGetAuthSession.mockResolvedValueOnce({
        data: { id: '1', email: 'a@example.com', pendingEmail: null },
        error: undefined,
        request: {} as Request,
        response: { status: 200 } as Response,
      } as never);
      const { result } = renderHook(() => useAuth(), { wrapper: createWrapper() });
      await waitFor(() => expect(result.current.isAuthenticated).toBe(true));
      expect(await AsyncStorage.getItem('versemate_cached_user')).not.toBeNull();
      const cachedWhenTokenCleared: (string | null)[] = [];
      mockTokenStorage.clearTokens.mockImplementation(async () => {
        cachedWhenTokenCleared.push(await AsyncStorage.getItem('versemate_cached_user'));
      });

      if (path === 'sign out') {
        mockPostAuthLogout.mockResolvedValue({} as never);
        await act(async () => {
          await result.current.logout();
        });
      } else {
        mockGetAuthSession.mockResolvedValueOnce({
          data: undefined,
          error: { message: 'Unauthorized' },
          request: {} as Request,
          response: { status: 401 } as Response,
        } as never);
        await act(async () => {
          await result.current.restoreSession();
        });
      }

      expect(cachedWhenTokenCleared).toEqual([null]);
    }
  );

  it.each(['login', 'signup', 'sso'])(
    'a %s whose session fetch fails offline leaves no token for the next start to pair with an earlier cached profile',
    async (method) => {
      let storedToken: string | null = null;
      mockTokenStorage.getAccessToken.mockImplementation(async () => storedToken);
      mockTokenStorage.setAccessToken.mockImplementation(async (token: string) => {
        storedToken = token;
      });
      mockTokenStorage.clearTokens.mockImplementation(async () => {
        storedToken = null;
      });
      await AsyncStorage.setItem(
        'versemate_cached_user',
        JSON.stringify({ id: 'account-a', email: 'a@example.com', pendingEmail: null })
      );
      const tokenBody = { accessToken: 'account-b-token', verified: true };
      mockPostAuthLogin.mockResolvedValueOnce({ data: tokenBody, error: undefined } as never);
      mockPostAuthSignup.mockResolvedValueOnce({ data: tokenBody, error: undefined } as never);
      const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(tokenBody),
      } as Response);
      try {
        const signIn = renderHook(() => useAuth(), { wrapper: createWrapper() });
        await waitFor(() => expect(signIn.result.current.isLoading).toBe(false));
        mockGetAuthSession.mockRejectedValueOnce(new TypeError('Network request failed'));

        await act(async () => {
          const attempt =
            method === 'login'
              ? signIn.result.current.login('b@example.com', 'password')
              : method === 'signup'
                ? signIn.result.current.signup('B', 'User', 'b@example.com', 'password')
                : signIn.result.current.loginWithSSO('google', 'id-token');
          await expect(attempt).rejects.toBeDefined();
        });
        signIn.unmount();

        mockGetAuthSession.mockRejectedValueOnce(new TypeError('Network request failed'));
        const nextStart = renderHook(() => useAuth(), { wrapper: createWrapper() });
        await waitFor(() => expect(nextStart.result.current.isLoading).toBe(false));

        expect(storedToken).toBeNull();
        expect(nextStart.result.current.user).toBeNull();
      } finally {
        fetchSpy.mockRestore();
      }
    }
  );

  it('an app killed while a sign in waits for its session cannot restore an earlier cached profile with the new token', async () => {
    let storedToken: string | null = null;
    mockTokenStorage.getAccessToken.mockImplementation(async () => storedToken);
    mockTokenStorage.setAccessToken.mockImplementation(async (token: string) => {
      storedToken = token;
    });
    const signIn = renderHook(() => useAuth(), { wrapper: createWrapper() });
    await waitFor(() => expect(signIn.result.current.isLoading).toBe(false));
    await AsyncStorage.setItem(
      'versemate_cached_user',
      JSON.stringify({ id: 'account-a', email: 'a@example.com', pendingEmail: null })
    );
    mockPostAuthLogin.mockResolvedValueOnce({
      data: { accessToken: 'account-b-token', verified: true },
      error: undefined,
    } as never);
    mockGetAuthSession.mockReturnValueOnce(new Promise(() => {}) as never);

    void signIn.result.current.login('b@example.com', 'password');
    await waitFor(() => expect(storedToken).toBe('account-b-token'));
    signIn.unmount();

    mockGetAuthSession.mockRejectedValueOnce(new TypeError('Network request failed'));
    const nextStart = renderHook(() => useAuth(), { wrapper: createWrapper() });
    await waitFor(() => expect(nextStart.result.current.isLoading).toBe(false));

    expect(nextStart.result.current.user).toBeNull();
  });

  it('a start with no token forgets a profile an interrupted sign out left behind', async () => {
    await AsyncStorage.setItem(
      'versemate_cached_user',
      JSON.stringify({ id: 'account-a', email: 'a@example.com', pendingEmail: null })
    );
    const { result } = renderHook(() => useAuth(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await waitFor(async () =>
      expect(await AsyncStorage.getItem('versemate_cached_user')).toBeNull()
    );
  });

  it('a sign in keeps its own error and drops the in-memory token when the token store cannot be cleared', async () => {
    mockPostAuthLogin.mockResolvedValueOnce({
      data: { accessToken: 'account-b-token', verified: true },
      error: undefined,
    } as never);
    const { result } = renderHook(() => useAuth(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    const networkError = new TypeError('Network request failed');
    mockGetAuthSession.mockRejectedValueOnce(networkError);
    mockTokenStorage.clearTokens.mockRejectedValueOnce(new Error('keychain unavailable'));

    await act(async () => {
      await expect(result.current.login('b@example.com', 'password')).rejects.toBe(networkError);
    });
    expect(clearTokenCache).toHaveBeenCalled();
  });

  it('a sign out still clears the token when the cached profile cannot be removed', async () => {
    mockTokenStorage.getAccessToken.mockResolvedValue('access-token');
    mockGetAuthSession.mockResolvedValueOnce({
      data: { id: '1', email: 'a@example.com', pendingEmail: null },
      error: undefined,
      request: {} as Request,
      response: { status: 200 } as Response,
    } as never);
    const { result } = renderHook(() => useAuth(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isAuthenticated).toBe(true));
    mockPostAuthLogout.mockResolvedValue({} as never);
    (AsyncStorage.removeItem as jest.Mock).mockRejectedValueOnce(new Error('storage unavailable'));

    await act(async () => {
      await result.current.logout();
    });

    expect(mockTokenStorage.clearTokens).toHaveBeenCalled();
    expect(result.current.isAuthenticated).toBe(false);
  });

  // Test 6: Session restore should handle missing tokens gracefully
  it('should remain unauthenticated when no tokens exist', async () => {
    mockTokenStorage.getAccessToken.mockResolvedValue(null);

    const { result } = renderHook(() => useAuth(), { wrapper: createWrapper() });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.isAuthenticated).toBe(false);
    expect(result.current.user).toBeNull();
    expect(mockGetAuthSession).not.toHaveBeenCalled();
    expect(forgetOfflineUserData).toHaveBeenCalledTimes(1);
    expect(forgetOfflineUserData).toHaveBeenCalledWith({ keepRecordedOwnersQueue: true });
    expect(forgetReadingHistory).not.toHaveBeenCalled();
  });

  // Test 7: Login failure should not update auth state
  it('should handle login failure without updating state', async () => {
    mockPostAuthLogin.mockResolvedValue({
      data: undefined,
      error: {
        error: 'Invalid credentials',
        message: 'Invalid credentials',
        data: null,
      },
      request: {} as Request,
      response: {} as Response,
    });

    const { result } = renderHook(() => useAuth(), { wrapper: createWrapper() });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    // Attempt login
    await expect(result.current.login('test@example.com', 'wrongpassword')).rejects.toThrow();

    // Verify state remains unauthenticated
    expect(result.current.isAuthenticated).toBe(false);
    expect(result.current.user).toBeNull();
    expect(mockTokenStorage.setAccessToken).not.toHaveBeenCalled();
  });

  // Test 8: useAuth hook should throw error when used outside AuthProvider
  it('should throw error when useAuth is used outside AuthProvider', () => {
    // Suppress console.error for this test
    const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

    expect(() => {
      renderHook(() => useAuth());
    }).toThrow('useAuth must be used within an AuthProvider');

    consoleSpy.mockRestore();
  });
});
