import AsyncStorage from '@react-native-async-storage/async-storage';
import { useNetInfo } from '@react-native-community/netinfo';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type React from 'react';
import { AppState } from 'react-native';
import { useAuth } from '@/contexts/AuthContext';
import { OfflineProvider, useOfflineContext } from '@/contexts/OfflineContext';
import { syncBadgeActivity } from '@/lib/badges/activity';
import { unsyncedKeys } from '@/lib/unsynced-changes/query-keys';
import * as offlineService from '@/services/offline';

// Unmock the context that is globally mocked in test-setup.ts
jest.unmock('@/contexts/OfflineContext');

// Mock dependencies
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
  removeItem: jest.fn(),
}));

jest.mock('@react-native-community/netinfo', () => ({
  useNetInfo: jest.fn(),
}));

jest.mock('@/lib/badges/activity', () => ({
  syncBadgeActivity: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('@/contexts/AuthContext', () => ({
  useAuth: jest.fn(),
}));

let mockForgetListener: (() => void) | undefined;
let mockUserDataEpoch = 0;

function forgetUserDataNow() {
  mockUserDataEpoch += 1;
  mockForgetListener?.();
}

jest.mock('@/services/offline', () => ({
  currentUserDataEpoch: jest.fn(() => mockUserDataEpoch),
  onOfflineUserDataForgotten: jest.fn((listener: () => void) => {
    mockForgetListener = listener;
    return () => {
      mockForgetListener = undefined;
    };
  }),
  initDatabase: jest.fn().mockResolvedValue(undefined),
  getDownloadedBibleVersions: jest.fn().mockResolvedValue([]),
  getDownloadedCommentaryLanguages: jest.fn().mockResolvedValue([]),
  getDownloadedTopicLanguages: jest.fn().mockResolvedValue([]),
  getLastSyncTime: jest.fn().mockResolvedValue(null),
  getMetadata: jest.fn().mockResolvedValue(null),
  getTotalStorageUsed: jest.fn().mockResolvedValue(0),
  isUserDataDownloaded: jest.fn().mockResolvedValue(false),
  runAutoSyncIfNeeded: jest.fn().mockResolvedValue(undefined),
  closeDatabase: jest.fn().mockResolvedValue(undefined),
  fetchManifest: jest.fn().mockResolvedValue({ bible_versions: [], commentaries: [], topics: [] }),
  getBibleVersionsDownloadInfo: jest.fn().mockResolvedValue([]),
  getCommentaryDownloadInfo: jest.fn().mockResolvedValue([]),
  getTopicsDownloadInfo: jest.fn().mockResolvedValue([]),
  buildLanguageBundles: jest.fn().mockReturnValue([]),
  processSyncQueue: jest
    .fn()
    .mockResolvedValue({ total: 0, succeeded: 0, failed: 0, rejected: 0, nextRetryAt: null }),
  downloadUserData: jest.fn().mockResolvedValue(true),
  deleteAllOfflineData: jest.fn().mockResolvedValue(undefined),
  getLanguageBundleStatus: jest.fn().mockResolvedValue('not_downloaded'),
}));

describe('OfflineContext', () => {
  const mockUseAuth = useAuth as jest.Mock;
  const mockUseNetInfo = useNetInfo as jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    mockUseAuth.mockReturnValue({ isAuthenticated: false });
    mockUseNetInfo.mockReturnValue({ isConnected: true });
    (AsyncStorage.getItem as jest.Mock).mockResolvedValue(null);
    (offlineService.getLastSyncTime as jest.Mock).mockResolvedValue(null);
    (offlineService.getMetadata as jest.Mock).mockResolvedValue(null);
    (offlineService.downloadUserData as jest.Mock).mockResolvedValue(true);
  });

  const userDataDownloadedAt = (at: Date) =>
    (offlineService.getMetadata as jest.Mock).mockImplementation(async (key: string) =>
      key === 'user-data'
        ? {
            resource_key: 'user-data',
            last_updated_at: at.toISOString(),
            downloaded_at: at.toISOString(),
            size_bytes: 1,
          }
        : null
    );

  const wrapper = ({ children }: { children: React.ReactNode }) => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    return (
      <QueryClientProvider client={queryClient}>
        <OfflineProvider>{children}</OfflineProvider>
      </QueryClientProvider>
    );
  };

  it('initializes correctly', async () => {
    const { result } = renderHook(() => useOfflineContext(), { wrapper });

    await waitFor(() => {
      expect(result.current.isInitialized).toBe(true);
    });

    expect(offlineService.initDatabase).toHaveBeenCalled();
    expect(result.current.isOnline).toBe(true);
  });

  it('detects offline status', async () => {
    mockUseNetInfo.mockReturnValue({ isConnected: false });
    const { result } = renderHook(() => useOfflineContext(), { wrapper });

    await waitFor(() => {
      expect(result.current.isInitialized).toBe(true);
    });

    expect(result.current.isOnline).toBe(false);
  });

  it('refreshes manifest', async () => {
    const { result } = renderHook(() => useOfflineContext(), { wrapper });

    await waitFor(() => expect(result.current.isInitialized).toBe(true));

    await act(async () => {
      await result.current.refreshManifest();
    });

    expect(offlineService.fetchManifest).toHaveBeenCalled();
  });

  it('auto-syncs user data when coming online and authenticated', async () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: true });

    // Start offline
    mockUseNetInfo.mockReturnValue({ isConnected: false });

    const { result, rerender } = renderHook(() => useOfflineContext(), { wrapper });
    await waitFor(() => expect(result.current.isInitialized).toBe(true));

    expect(offlineService.downloadUserData).not.toHaveBeenCalled();

    // Go online
    mockUseNetInfo.mockReturnValue({ isConnected: true });
    rerender({});

    await waitFor(
      () => {
        expect(offlineService.downloadUserData).toHaveBeenCalled();
      },
      { timeout: 2000 }
    );
  });

  it('processes sync queue when coming online', async () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: true });
    mockUseNetInfo.mockReturnValue({ isConnected: false });

    const { result, rerender } = renderHook(() => useOfflineContext(), { wrapper });
    await waitFor(() => expect(result.current.isInitialized).toBe(true));

    expect(offlineService.processSyncQueue).not.toHaveBeenCalled();

    mockUseNetInfo.mockReturnValue({ isConnected: true });
    rerender({});

    await waitFor(() => expect(offlineService.processSyncQueue).toHaveBeenCalled(), {
      timeout: 2000,
    });
  });

  it('does not send the sync queue while nobody is signed in', async () => {
    const { result } = renderHook(() => useOfflineContext(), { wrapper });
    await waitFor(() => expect(result.current.isInitialized).toBe(true));
    await new Promise((resolve) => setTimeout(resolve, 100));

    expect(offlineService.processSyncQueue).not.toHaveBeenCalled();
  });

  it('reads the notes kept on the phone again once the account data is downloaded', async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    queryClient.setQueryData(['local-notes-offline-fallback'], []);
    const { result } = renderHook(() => useOfflineContext(), {
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <QueryClientProvider client={queryClient}>
          <OfflineProvider>{children}</OfflineProvider>
        </QueryClientProvider>
      ),
    });
    await waitFor(() => expect(result.current.isInitialized).toBe(true));

    await act(async () => {
      await result.current.syncUserData();
    });

    expect(queryClient.getQueryState(['local-notes-offline-fallback'])?.isInvalidated).toBe(true);
  });

  it('runs the sync queue again when a failed change is due for its retry', async () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: true });
    (offlineService.processSyncQueue as jest.Mock).mockResolvedValueOnce({
      total: 1,
      succeeded: 0,
      failed: 1,
      nextRetryAt: Date.now() + 50,
    });

    renderHook(() => useOfflineContext(), { wrapper });

    await waitFor(() => expect(offlineService.processSyncQueue).toHaveBeenCalledTimes(2), {
      timeout: 2000,
    });
  });

  it('keeps one retry after the device goes offline and back before it is due', async () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: true });
    (offlineService.processSyncQueue as jest.Mock).mockResolvedValueOnce({
      total: 1,
      succeeded: 0,
      failed: 1,
      nextRetryAt: Date.now() + 150,
    });
    const { rerender } = renderHook(() => useOfflineContext(), { wrapper });
    await waitFor(() => expect(offlineService.processSyncQueue).toHaveBeenCalledTimes(1));

    mockUseNetInfo.mockReturnValue({ isConnected: false });
    rerender({});
    mockUseNetInfo.mockReturnValue({ isConnected: true });
    rerender({});
    await waitFor(() => expect(offlineService.processSyncQueue).toHaveBeenCalledTimes(2));
    await new Promise((resolve) => setTimeout(resolve, 400));

    expect(offlineService.processSyncQueue).toHaveBeenCalledTimes(2);
  });

  it('does not retry the sync queue while the device is offline', async () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: true });
    (offlineService.processSyncQueue as jest.Mock).mockResolvedValueOnce({
      total: 1,
      succeeded: 0,
      failed: 1,
      nextRetryAt: Date.now() + 150,
    });
    const { rerender } = renderHook(() => useOfflineContext(), { wrapper });
    await waitFor(() => expect(offlineService.processSyncQueue).toHaveBeenCalledTimes(1));

    mockUseNetInfo.mockReturnValue({ isConnected: false });
    rerender({});
    await new Promise((resolve) => setTimeout(resolve, 400));

    expect(offlineService.processSyncQueue).toHaveBeenCalledTimes(1);
  });

  it('keeps the retry of a run that ends after the device went offline and back', async () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: true });
    let finishFirstRun: (value: unknown) => void = () => {};
    (offlineService.processSyncQueue as jest.Mock).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishFirstRun = resolve;
        })
    );
    const { rerender } = renderHook(() => useOfflineContext(), { wrapper });
    await waitFor(() => expect(offlineService.processSyncQueue).toHaveBeenCalledTimes(1));

    mockUseNetInfo.mockReturnValue({ isConnected: false });
    rerender({});
    mockUseNetInfo.mockReturnValue({ isConnected: true });
    rerender({});
    await act(async () => {
      finishFirstRun({ total: 1, succeeded: 0, failed: 1, nextRetryAt: Date.now() + 50 });
    });

    await waitFor(() => expect(offlineService.processSyncQueue).toHaveBeenCalledTimes(2), {
      timeout: 2000,
    });
  });

  it('runs the sync queue at once when asked to, while online', async () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: true });
    const { result } = renderHook(() => useOfflineContext(), { wrapper });
    await waitFor(() => expect(offlineService.processSyncQueue).toHaveBeenCalledTimes(1));

    act(() => result.current.syncNow());

    await waitFor(() => expect(offlineService.processSyncQueue).toHaveBeenCalledTimes(2));
  });

  it('reads the changes set aside again after each sync pass', async () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: true });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    queryClient.setQueryData(unsyncedKeys.summary('u1'), { entries: [], waiting: 0 });
    renderHook(() => useOfflineContext(), {
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <QueryClientProvider client={queryClient}>
          <OfflineProvider>{children}</OfflineProvider>
        </QueryClientProvider>
      ),
    });

    await waitFor(() => expect(offlineService.processSyncQueue).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(queryClient.getQueryState(unsyncedKeys.summary('u1'))?.isInvalidated).toBe(true)
    );
  });

  it('runs the sync queue once more when asked to during a run', async () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: true });
    let finishFirstRun: (value: unknown) => void = () => {};
    (offlineService.processSyncQueue as jest.Mock).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishFirstRun = resolve;
        })
    );
    const { result } = renderHook(() => useOfflineContext(), { wrapper });
    await waitFor(() => expect(offlineService.processSyncQueue).toHaveBeenCalledTimes(1));

    act(() => result.current.syncNow());
    await act(async () => {
      finishFirstRun({ total: 0, succeeded: 0, failed: 0, rejected: 0, nextRetryAt: null });
    });

    await waitFor(() => expect(offlineService.processSyncQueue).toHaveBeenCalledTimes(2));
  });

  it('waits for the connection when asked to run the sync queue offline', async () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: true });
    mockUseNetInfo.mockReturnValue({ isConnected: false });
    const { result, rerender } = renderHook(() => useOfflineContext(), { wrapper });
    await waitFor(() => expect(result.current.isInitialized).toBe(true));

    act(() => result.current.syncNow());
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(offlineService.processSyncQueue).not.toHaveBeenCalled();

    mockUseNetInfo.mockReturnValue({ isConnected: true });
    rerender({});
    await waitFor(() => expect(offlineService.processSyncQueue).toHaveBeenCalledTimes(1));
  });

  it('refreshes the user data when the server refused a queued change', async () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: true });
    userDataDownloadedAt(new Date());
    (offlineService.processSyncQueue as jest.Mock).mockResolvedValueOnce({
      total: 1,
      succeeded: 0,
      failed: 0,
      rejected: 1,
      nextRetryAt: null,
    });

    renderHook(() => useOfflineContext(), { wrapper });

    await waitFor(() => expect(offlineService.downloadUserData).toHaveBeenCalledTimes(1));
  });

  it('reads the changes kept on the phone again once queued ones are sent, even when the download fails', async () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: true });
    (offlineService.processSyncQueue as jest.Mock).mockResolvedValueOnce({
      total: 1,
      succeeded: 1,
      failed: 0,
      rejected: 0,
      nextRetryAt: null,
    });
    (offlineService.downloadUserData as jest.Mock).mockResolvedValueOnce(false);
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const phoneKeys = [
      ['local-notes-offline-fallback'],
      ['local-all-highlights-offline-fallback'],
      ['local-chapter-highlights-offline-fallback', 1, 2],
      ['local-bookmarks-offline-fallback'],
    ];
    for (const key of phoneKeys) queryClient.setQueryData(key, []);

    renderHook(() => useOfflineContext(), {
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <QueryClientProvider client={queryClient}>
          <OfflineProvider>{children}</OfflineProvider>
        </QueryClientProvider>
      ),
    });

    await waitFor(() => expect(offlineService.downloadUserData).toHaveBeenCalledTimes(1));
    expect(phoneKeys.map((key) => queryClient.getQueryState(key)?.isInvalidated)).toEqual([
      true,
      true,
      true,
      true,
    ]);
  });

  it('leaves the changes kept on the phone as they are when the queue sent nothing and the download fails', async () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: true });
    (offlineService.downloadUserData as jest.Mock).mockResolvedValueOnce(false);
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    queryClient.setQueryData(['local-notes-offline-fallback'], []);

    renderHook(() => useOfflineContext(), {
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <QueryClientProvider client={queryClient}>
          <OfflineProvider>{children}</OfflineProvider>
        </QueryClientProvider>
      ),
    });

    await waitFor(() => expect(offlineService.downloadUserData).toHaveBeenCalledTimes(1));
    expect(queryClient.getQueryState(['local-notes-offline-fallback'])?.isInvalidated).toBe(false);
  });

  it('downloads the account data after a sign in even when the Bible content was checked recently', async () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: true });
    (offlineService.getLastSyncTime as jest.Mock).mockResolvedValue(new Date());

    renderHook(() => useOfflineContext(), { wrapper });

    await waitFor(() => expect(offlineService.downloadUserData).toHaveBeenCalledTimes(1));
  });

  it('downloads the account data again once its last download is an hour old', async () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: true });
    (offlineService.getLastSyncTime as jest.Mock).mockResolvedValue(new Date());
    userDataDownloadedAt(new Date(Date.now() - 61 * 60 * 1000));

    renderHook(() => useOfflineContext(), { wrapper });

    await waitFor(() => expect(offlineService.downloadUserData).toHaveBeenCalledTimes(1));
  });

  it('downloads the account data when a reader signs in with the app already open', async () => {
    (offlineService.getLastSyncTime as jest.Mock).mockResolvedValue(new Date());
    const { result, rerender } = renderHook(() => useOfflineContext(), { wrapper });
    await waitFor(() => expect(result.current.isInitialized).toBe(true));
    expect(offlineService.downloadUserData).not.toHaveBeenCalled();

    mockUseAuth.mockReturnValue({ isAuthenticated: true });
    rerender({});

    await waitFor(() => expect(offlineService.downloadUserData).toHaveBeenCalledTimes(1));
  });

  it('downloads the account data when the time of its last download cannot be read', async () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: true });
    (offlineService.getMetadata as jest.Mock).mockResolvedValue({
      resource_key: 'user-data',
      last_updated_at: '',
      downloaded_at: '',
      size_bytes: 1,
    });

    renderHook(() => useOfflineContext(), { wrapper });

    await waitFor(() => expect(offlineService.downloadUserData).toHaveBeenCalledTimes(1));
  });

  const reconnect = async (rerender: (props: object) => void) => {
    mockUseNetInfo.mockReturnValue({ isConnected: false });
    rerender({});
    mockUseNetInfo.mockReturnValue({ isConnected: true });
    rerender({});
    await new Promise((resolve) => setTimeout(resolve, 20));
  };

  const silenceWarnings = () => jest.spyOn(console, 'warn').mockImplementation(() => {});

  it('waits before downloading again after a failed download, however often the network returns', async () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: true });
    (offlineService.downloadUserData as jest.Mock).mockRejectedValueOnce(new Error('500'));
    const warn = silenceWarnings();
    try {
      const { rerender } = renderHook(() => useOfflineContext(), { wrapper });
      await waitFor(() => expect(warn).toHaveBeenCalled());
      await reconnect(rerender);
      await reconnect(rerender);
      await waitFor(() => expect(offlineService.processSyncQueue).toHaveBeenCalledTimes(3));

      expect(offlineService.downloadUserData).toHaveBeenCalledTimes(1);
    } finally {
      warn.mockRestore();
    }
  });

  it('tries the failed download again on its own once the wait is over', async () => {
    jest.useFakeTimers();
    mockUseAuth.mockReturnValue({ isAuthenticated: true });
    (offlineService.downloadUserData as jest.Mock).mockRejectedValueOnce(new Error('500'));
    const warn = silenceWarnings();
    try {
      renderHook(() => useOfflineContext(), { wrapper });
      await waitFor(() => expect(warn).toHaveBeenCalled());
      expect(offlineService.downloadUserData).toHaveBeenCalledTimes(1);

      await act(async () => {
        jest.advanceTimersByTime(4 * 60 * 1000);
      });
      expect(offlineService.downloadUserData).toHaveBeenCalledTimes(1);

      await act(async () => {
        jest.advanceTimersByTime(60 * 1000 + 100);
      });
      await waitFor(() => expect(offlineService.downloadUserData).toHaveBeenCalledTimes(2));
    } finally {
      warn.mockRestore();
      jest.useRealTimers();
    }
  });

  it('owes the failed download until it succeeds, and does not spin once the wait is over', async () => {
    jest.useFakeTimers();
    mockUseAuth.mockReturnValue({ isAuthenticated: true });
    userDataDownloadedAt(new Date());
    (offlineService.processSyncQueue as jest.Mock).mockResolvedValueOnce({
      total: 1,
      succeeded: 1,
      failed: 0,
      rejected: 0,
      nextRetryAt: null,
    });
    (offlineService.downloadUserData as jest.Mock).mockRejectedValueOnce(new Error('500'));
    const warn = silenceWarnings();
    try {
      renderHook(() => useOfflineContext(), { wrapper });
      await waitFor(() => expect(warn).toHaveBeenCalled());

      await act(async () => {
        jest.advanceTimersByTime(5 * 60 * 1000 + 100);
      });
      await waitFor(() => expect(offlineService.downloadUserData).toHaveBeenCalledTimes(2));
      const queueRuns = (offlineService.processSyncQueue as jest.Mock).mock.calls.length;

      await act(async () => {
        jest.advanceTimersByTime(2000);
      });
      expect(offlineService.processSyncQueue).toHaveBeenCalledTimes(queueRuns);
    } finally {
      warn.mockRestore();
      jest.useRealTimers();
    }
  });

  it('does not spin on the retry timer when the phone cannot be read after a failure', async () => {
    jest.useFakeTimers();
    mockUseAuth.mockReturnValue({ isAuthenticated: true });
    (offlineService.downloadUserData as jest.Mock).mockRejectedValueOnce(new Error('500'));
    const warn = silenceWarnings();
    try {
      renderHook(() => useOfflineContext(), { wrapper });
      await waitFor(() => expect(warn).toHaveBeenCalled());
      (offlineService.getMetadata as jest.Mock).mockRejectedValue(new Error('database is locked'));

      await act(async () => {
        jest.advanceTimersByTime(5 * 60 * 1000 + 100);
      });
      const queueRuns = (offlineService.processSyncQueue as jest.Mock).mock.calls.length;
      await act(async () => {
        jest.advanceTimersByTime(2000);
      });

      expect(offlineService.processSyncQueue).toHaveBeenCalledTimes(queueRuns);
    } finally {
      warn.mockRestore();
      jest.useRealTimers();
    }
  });

  it('still owes the failed download when the phone cannot be read as the wait ends', async () => {
    jest.useFakeTimers();
    mockUseAuth.mockReturnValue({ isAuthenticated: true });
    (offlineService.downloadUserData as jest.Mock).mockRejectedValueOnce(new Error('500'));
    const warn = silenceWarnings();
    try {
      renderHook(() => useOfflineContext(), { wrapper });
      await waitFor(() => expect(warn).toHaveBeenCalled());
      (offlineService.getMetadata as jest.Mock).mockRejectedValueOnce(
        new Error('database is locked')
      );

      await act(async () => {
        jest.advanceTimersByTime(5 * 60 * 1000 + 100);
      });
      await waitFor(() => expect(offlineService.getMetadata).toHaveBeenCalledTimes(2));
      expect(offlineService.downloadUserData).toHaveBeenCalledTimes(1);

      await act(async () => {
        jest.advanceTimersByTime(5 * 60 * 1000 + 100);
      });
      await waitFor(() => expect(offlineService.downloadUserData).toHaveBeenCalledTimes(2));
    } finally {
      warn.mockRestore();
      jest.useRealTimers();
    }
  });

  it('lets the next account download at once after a failure under the previous one', async () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: true });
    (offlineService.downloadUserData as jest.Mock).mockRejectedValueOnce(new Error('500'));
    const warn = silenceWarnings();
    try {
      const { rerender } = renderHook(() => useOfflineContext(), { wrapper });
      await waitFor(() => expect(warn).toHaveBeenCalled());

      forgetUserDataNow();
      await reconnect(rerender);

      await waitFor(() => expect(offlineService.downloadUserData).toHaveBeenCalledTimes(2));
    } finally {
      warn.mockRestore();
    }
  });

  it('does not hold the next account back when a download from before the account changed fails', async () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: true });
    let failOldDownload: (error: Error) => void = () => {};
    (offlineService.downloadUserData as jest.Mock).mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          failOldDownload = reject;
        })
    );
    const warn = silenceWarnings();
    try {
      const { rerender } = renderHook(() => useOfflineContext(), { wrapper });
      await waitFor(() => expect(offlineService.downloadUserData).toHaveBeenCalledTimes(1));

      forgetUserDataNow();
      await act(async () => {
        failOldDownload(new Error('401'));
      });
      await waitFor(() => expect(warn).toHaveBeenCalled());
      await reconnect(rerender);

      await waitFor(() => expect(offlineService.downloadUserData).toHaveBeenCalledTimes(2));
    } finally {
      warn.mockRestore();
    }
  });

  it('neither downloads nor crashes when the last download time cannot be read from the phone', async () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: true });
    (offlineService.getMetadata as jest.Mock).mockRejectedValue(new Error('database is locked'));
    const warn = silenceWarnings();
    try {
      const { result } = renderHook(() => useOfflineContext(), { wrapper });

      await waitFor(() =>
        expect(warn).toHaveBeenCalledWith(
          '[Offline Context] Reconnect sync failed:',
          expect.any(Error)
        )
      );
      expect(offlineService.downloadUserData).not.toHaveBeenCalled();
      expect(result.current.isUserDataSynced).toBe(false);
    } finally {
      warn.mockRestore();
    }
  });

  it('skips the refresh after a recent sync when nothing in the queue changed', async () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: true });
    userDataDownloadedAt(new Date(Date.now() - 59 * 60 * 1000));

    renderHook(() => useOfflineContext(), { wrapper });
    await waitFor(() => expect(offlineService.processSyncQueue).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setTimeout(resolve, 100));

    expect(offlineService.downloadUserData).not.toHaveBeenCalled();
  });

  it('schedules no retry when the queue result carries no retry time', async () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: true });
    (offlineService.processSyncQueue as jest.Mock).mockResolvedValueOnce({
      total: 0,
      succeeded: 0,
      failed: 0,
    });

    renderHook(() => useOfflineContext(), { wrapper });
    await waitFor(() => expect(offlineService.processSyncQueue).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setTimeout(resolve, 300));

    expect(offlineService.processSyncQueue).toHaveBeenCalledTimes(1);
  });

  it('resets all data correctly', async () => {
    const { result } = renderHook(() => useOfflineContext(), { wrapper });
    await waitFor(() => expect(result.current.isInitialized).toBe(true));

    await act(async () => {
      await result.current.deleteAllData();
    });

    expect(offlineService.deleteAllOfflineData).toHaveBeenCalled();
    expect(result.current.lastSyncTime).toBeNull();
    expect(result.current.totalStorageUsed).toBe(0);
  });

  it('stops reading the offline user data once it is forgotten at sign out', async () => {
    (offlineService.isUserDataDownloaded as jest.Mock).mockResolvedValueOnce(true);
    const queryClient = new QueryClient();
    queryClient.setQueryData(['local-notes-offline-fallback'], [{ note_id: 1 }]);
    queryClient.setQueryData(
      ['local-chapter-highlights-offline-fallback', 1, 1],
      [{ highlight_id: 1 }]
    );
    queryClient.setQueryData(['local-bookmarks-offline-fallback'], [{ favorite_id: 1 }]);
    queryClient.setQueryData(['local-bible-chapter', 'NASB1995', 1, 1], { verses: [] });
    const { result } = renderHook(() => useOfflineContext(), {
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <QueryClientProvider client={queryClient}>
          <OfflineProvider>{children}</OfflineProvider>
        </QueryClientProvider>
      ),
    });
    await waitFor(() => expect(result.current.isUserDataSynced).toBe(true));

    act(() => {
      forgetUserDataNow();
    });

    expect(result.current.isUserDataSynced).toBe(false);
    expect(queryClient.getQueryData(['local-notes-offline-fallback'])).toBeUndefined();
    expect(
      queryClient.getQueryData(['local-chapter-highlights-offline-fallback', 1, 1])
    ).toBeUndefined();
    expect(queryClient.getQueryData(['local-bookmarks-offline-fallback'])).toBeUndefined();
    expect(queryClient.getQueryData(['local-bible-chapter', 'NASB1995', 1, 1])).toEqual({
      verses: [],
    });
  });

  it('does not mark the user data synced when it was forgotten while being read at start', async () => {
    let finishRead: (synced: boolean) => void = () => {};
    (offlineService.isUserDataDownloaded as jest.Mock).mockReturnValueOnce(
      new Promise<boolean>((resolve) => {
        finishRead = resolve;
      })
    );
    const { result } = renderHook(() => useOfflineContext(), { wrapper });
    await waitFor(() => expect(offlineService.isUserDataDownloaded).toHaveBeenCalled());

    act(() => {
      forgetUserDataNow();
    });
    await act(async () => {
      finishRead(true);
    });

    await waitFor(() => expect(result.current.isInitialized).toBe(true));
    expect(result.current.isUserDataSynced).toBe(false);
  });

  it('does not mark the user data synced when the auto-sync download was dropped by a sign out', async () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: true });
    (offlineService.downloadUserData as jest.Mock).mockResolvedValueOnce(false);
    const { result } = renderHook(() => useOfflineContext(), { wrapper });

    await waitFor(() => expect(offlineService.downloadUserData).toHaveBeenCalled());
    await waitFor(() => expect(result.current.isInitialized).toBe(true));

    expect(result.current.isUserDataSynced).toBe(false);
  });

  it('does not mark the user data synced when the download was dropped by a sign out', async () => {
    (offlineService.downloadUserData as jest.Mock).mockResolvedValueOnce(false);
    const { result } = renderHook(() => useOfflineContext(), { wrapper });
    await waitFor(() => expect(result.current.isInitialized).toBe(true));

    await act(async () => {
      await result.current.syncUserData();
    });

    expect(result.current.isUserDataSynced).toBe(false);
  });

  it('does not mark the user data synced when a sign out lands right after the auto-sync stored it', async () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: true });
    (offlineService.downloadUserData as jest.Mock).mockImplementationOnce(async () => {
      mockUserDataEpoch += 1;
      return true;
    });
    const { result } = renderHook(() => useOfflineContext(), { wrapper });

    await waitFor(() => expect(offlineService.downloadUserData).toHaveBeenCalled());
    await waitFor(() => expect(result.current.isInitialized).toBe(true));

    expect(result.current.isUserDataSynced).toBe(false);
  });

  it('does not mark the user data synced when a sign out lands right after a manual sync stored it', async () => {
    const { result } = renderHook(() => useOfflineContext(), { wrapper });
    await waitFor(() => expect(result.current.isInitialized).toBe(true));
    (offlineService.downloadUserData as jest.Mock).mockImplementationOnce(async () => {
      mockUserDataEpoch += 1;
      return true;
    });

    await act(async () => {
      await result.current.syncUserData();
    });

    expect(result.current.isUserDataSynced).toBe(false);
  });

  /**
   * Reconnect race prevention (TDD)
   *
   * Protects Change C3: Reconnect race condition.
   * When the network state flickers (false→true rapidly), downloadUserData
   * should be guarded to prevent multiple concurrent executions.
   */
  describe('reconnect race prevention (TDD)', () => {
    it('[TDD] downloadUserData is called at most once during rapid reconnect', async () => {
      mockUseAuth.mockReturnValue({ isAuthenticated: true });

      // Start offline
      mockUseNetInfo.mockReturnValue({ isConnected: false });

      const { result, rerender } = renderHook(() => useOfflineContext(), { wrapper });
      await waitFor(() => expect(result.current.isInitialized).toBe(true));

      // Rapid reconnect: toggle online 3 times quickly
      // Cycle 1: online
      mockUseNetInfo.mockReturnValue({ isConnected: true });
      rerender({});
      // Cycle 2: offline again
      mockUseNetInfo.mockReturnValue({ isConnected: false });
      rerender({});
      // Cycle 3: online again
      mockUseNetInfo.mockReturnValue({ isConnected: true });
      rerender({});

      await waitFor(
        () => {
          expect(offlineService.downloadUserData).toHaveBeenCalled();
        },
        { timeout: 2000 }
      );

      // downloadUserData should be called at most once during rapid reconnect
      // Will FAIL until the reconnect guard is tightened
      expect(offlineService.downloadUserData).toHaveBeenCalledTimes(1);
    });

    it('[REGRESSION] sync queue is processed exactly once when coming back online', async () => {
      mockUseAuth.mockReturnValue({ isAuthenticated: true });
      mockUseNetInfo.mockReturnValue({ isConnected: false });

      const { result, rerender } = renderHook(() => useOfflineContext(), { wrapper });
      await waitFor(() => expect(result.current.isInitialized).toBe(true));

      expect(offlineService.processSyncQueue).not.toHaveBeenCalled();

      mockUseNetInfo.mockReturnValue({ isConnected: true });
      rerender({});

      await waitFor(() => expect(offlineService.processSyncQueue).toHaveBeenCalled(), {
        timeout: 2000,
      });

      expect(offlineService.processSyncQueue).toHaveBeenCalledTimes(1);
    });
  });

  describe('badge counts', () => {
    it('sends the badge counts again when a signed-in reader comes back online', async () => {
      mockUseAuth.mockReturnValue({ isAuthenticated: true });
      const { rerender } = renderHook(() => useOfflineContext(), { wrapper });
      await waitFor(() => expect(syncBadgeActivity).toHaveBeenCalledTimes(1));
      mockUseNetInfo.mockReturnValue({ isConnected: false });
      rerender({});
      mockUseNetInfo.mockReturnValue({ isConnected: true });
      rerender({});
      await waitFor(() => expect(syncBadgeActivity).toHaveBeenCalledTimes(2));
    });

    it('sends the badge counts when a signed-in reader brings the app back to the front', async () => {
      mockUseAuth.mockReturnValue({ isAuthenticated: true });
      const listeners: ((state: string) => void)[] = [];
      const appState = jest
        .spyOn(AppState, 'addEventListener')
        .mockImplementation((_, listener) => {
          listeners.push(listener as (state: string) => void);
          return { remove: jest.fn() } as unknown as ReturnType<typeof AppState.addEventListener>;
        });
      renderHook(() => useOfflineContext(), { wrapper });
      await waitFor(() => expect(syncBadgeActivity).toHaveBeenCalledTimes(1));
      act(() => {
        for (const listener of listeners) listener('active');
      });
      appState.mockRestore();
      expect(syncBadgeActivity).toHaveBeenCalledTimes(2);
    });
  });
});
