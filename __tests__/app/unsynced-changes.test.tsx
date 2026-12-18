import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react-native';
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import type React from 'react';
import { Alert } from 'react-native';
import UnsyncedChanges from '@/app/unsynced-changes';
import { UnsyncedChangesRow } from '@/components/settings/UnsyncedChangesRow';
import { useAuth } from '@/contexts/AuthContext';
import { useOfflineContext } from '@/contexts/OfflineContext';
import { useLogoutWithUnsavedChanges } from '@/hooks/use-unsynced-changes';
import {
  discardUnsyncedChange,
  getUnsyncedSummary,
  retryUnsyncedEntry,
  type UnsyncedEntry,
  type UnsyncedSummary,
} from '@/services/offline';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), back: jest.fn() } }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn().mockResolvedValue(true) }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@/services/offline', () => ({
  getUnsyncedSummary: jest.fn(),
  retryUnsyncedEntry: jest.fn().mockResolvedValue(true),
  discardUnsyncedChange: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: jest.fn() }));
jest.mock('@/contexts/OfflineContext', () => ({
  useOfflineContext: jest.fn(),
  LOCAL_USER_DATA_QUERY_ROOTS: new Set(['notes']),
}));
const mockShowToast = jest.fn();
jest.mock('@/contexts/ToastContext', () => ({
  useToast: () => ({ showToast: mockShowToast, hideToast: jest.fn() }),
}));
jest.mock('@/contexts/ThemeContext', () => {
  const { getColors } = jest.requireActual('@/theme/tokens');
  return { useTheme: () => ({ colors: getColors('light'), mode: 'light' }) };
});

const alertSpy = jest.spyOn(Alert, 'alert');
const summaryMock = getUnsyncedSummary as jest.Mock;
const authMock = useAuth as jest.Mock;
const offlineMock = useOfflineContext as jest.Mock;
const syncNow = jest.fn();

const note = (over: Partial<UnsyncedEntry> = {}): UnsyncedEntry => ({
  type: 'NOTE',
  entityKey: 'note:n1',
  ids: [7],
  kind: 'UPDATE',
  isNew: false,
  reason: 'refused',
  superseded: false,
  createdAt: '2026-12-01T10:00:00.000Z',
  text: 'Love is patient',
  color: null,
  bookId: 46,
  chapterNumber: 13,
  verseStart: 4,
  verseEnd: null,
  insightType: null,
  ...over,
});

const summaryOf = (entries: UnsyncedEntry[], waiting = 0): UnsyncedSummary => ({
  entries,
  waiting,
});

let client: QueryClient;
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);

type Button = { text: string; onPress?: () => unknown };
const pressAlertButton = async (text: string) => {
  const buttons = alertSpy.mock.calls.at(-1)?.[2] as Button[];
  await act(async () => {
    await buttons.find((b) => b.text === text)?.onPress?.();
  });
};

afterEach(() => onlineManager.setOnline(true));

beforeEach(() => {
  jest.clearAllMocks();
  alertSpy.mockImplementation(() => {});
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  authMock.mockReturnValue({ isAuthenticated: true, user: { id: 'u1' } });
  offlineMock.mockReturnValue({ isOnline: true, syncNow });
});

describe('Unsynced changes screen', () => {
  it('shows the empty state with the count still waiting to be sent', async () => {
    summaryMock.mockResolvedValue(summaryOf([], 2));
    render(<UnsyncedChanges />, { wrapper });
    expect(await screen.findByText('Everything is saved')).toBeTruthy();
    expect(screen.getByText('2 more changes are waiting to be sent.')).toBeTruthy();
  });

  it('describes a note with its reference, text and reason, and copies the text', async () => {
    summaryMock.mockResolvedValue(summaryOf([note()]));
    render(<UnsyncedChanges />, { wrapper });
    expect(await screen.findByText('Edited note · 1 Corinthians 13:4')).toBeTruthy();
    expect(screen.getByText('Love is patient')).toBeTruthy();
    expect(screen.getByText("Your account didn't accept this change")).toBeTruthy();
    fireEvent.press(screen.getByTestId('unsynced-copy'));
    await waitFor(() => expect(Clipboard.setStringAsync).toHaveBeenCalledWith('Love is patient'));
    expect(mockShowToast).toHaveBeenCalledWith('Copied');
  });

  it('offers no Retry on a change a newer one replaced', async () => {
    summaryMock.mockResolvedValue(summaryOf([note({ superseded: true })]));
    render(<UnsyncedChanges />, { wrapper });
    expect(await screen.findByText('A newer change replaced this one.')).toBeTruthy();
    expect(screen.queryByTestId('unsynced-retry')).toBeNull();
  });

  it('retries a change, refreshes the list and asks for a sync', async () => {
    summaryMock.mockResolvedValueOnce(summaryOf([note()])).mockResolvedValue(summaryOf([]));
    render(<UnsyncedChanges />, { wrapper });
    fireEvent.press(await screen.findByTestId('unsynced-retry'));
    expect(await screen.findByText('Everything is saved')).toBeTruthy();
    expect(retryUnsyncedEntry).toHaveBeenCalledWith(expect.objectContaining({ ids: [7] }));
    expect(syncNow).toHaveBeenCalled();
  });

  it('discards only after the confirmation, Cancel keeps the change, and the row count follows', async () => {
    summaryMock
      .mockResolvedValueOnce(summaryOf([note(), note({ ids: [8], entityKey: 'note:n2' })]))
      .mockResolvedValue(summaryOf([note({ ids: [8], entityKey: 'note:n2' })]));
    render(
      <>
        <UnsyncedChangesRow />
        <UnsyncedChanges />
      </>,
      { wrapper }
    );
    expect(await screen.findByText('2 changes not saved to your account')).toBeTruthy();
    fireEvent.press(screen.getAllByTestId('unsynced-discard')[0]);
    expect(alertSpy.mock.calls.at(-1)?.[1]).toBe(
      'Edited note, 1 Corinthians 13:4 goes back to what your account has.'
    );
    await pressAlertButton('Cancel');
    expect(discardUnsyncedChange).not.toHaveBeenCalled();

    fireEvent.press(screen.getAllByTestId('unsynced-discard')[0]);
    await pressAlertButton('Discard');
    expect(discardUnsyncedChange).toHaveBeenCalledWith(expect.objectContaining({ ids: [7] }));
    expect(await screen.findByText('1 change not saved to your account')).toBeTruthy();
    expect(screen.queryByTestId('unsynced-entry-7')).toBeNull();
  });

  it('tells the user when a discard fails', async () => {
    summaryMock.mockResolvedValue(summaryOf([note()]));
    (discardUnsyncedChange as jest.Mock).mockRejectedValueOnce(new Error('offline'));
    render(<UnsyncedChanges />, { wrapper });
    fireEvent.press(await screen.findByTestId('unsynced-discard'));
    await pressAlertButton('Discard');
    expect(mockShowToast).toHaveBeenCalledWith(
      "Couldn't discard. Check your connection and try again.",
      { kind: 'error' }
    );
  });

  it('offline, discards only items that never reached the account', async () => {
    offlineMock.mockReturnValue({ isOnline: false, syncNow });
    summaryMock.mockResolvedValue(
      summaryOf([note(), note({ ids: [9], entityKey: 'note:temp-1', kind: 'CREATE', isNew: true })])
    );
    render(<UnsyncedChanges />, { wrapper });
    await screen.findByTestId('unsynced-entry-7');
    expect(screen.getAllByTestId('unsynced-discard')).toHaveLength(1);
    expect(screen.getByText('Connect to the internet to discard this change.')).toBeTruthy();
  });
});

describe('Unsynced changes row', () => {
  it('shows the count and opens the screen', async () => {
    summaryMock.mockResolvedValue(summaryOf([note(), note({ ids: [8] })], 3));
    render(<UnsyncedChangesRow />, { wrapper });
    fireEvent.press(await screen.findByText('2 changes not saved to your account'));
    expect(router.push).toHaveBeenCalledWith('/unsynced-changes');
  });

  it('shows the count while the phone is offline', async () => {
    onlineManager.setOnline(false);
    summaryMock.mockResolvedValue(summaryOf([note()]));
    render(<UnsyncedChangesRow />, { wrapper });
    expect(await screen.findByText('1 change not saved to your account')).toBeTruthy();
  });

  it('is hidden when nothing is set aside', async () => {
    summaryMock.mockResolvedValue(summaryOf([], 3));
    render(<UnsyncedChangesRow />, { wrapper });
    await waitFor(() => expect(summaryMock).toHaveBeenCalled());
    expect(screen.queryByTestId('unsynced-changes-row')).toBeNull();
  });

  it('is hidden when signed out, without reading the queue', () => {
    authMock.mockReturnValue({ isAuthenticated: false, user: null });
    render(<UnsyncedChangesRow />, { wrapper });
    expect(screen.queryByTestId('unsynced-changes-row')).toBeNull();
    expect(summaryMock).not.toHaveBeenCalled();
  });
});

describe('Log out with unsaved changes', () => {
  const setup = () => renderHook(() => useLogoutWithUnsavedChanges(), { wrapper }).result;
  const logOut = jest.fn();
  const nothingUnsaved = jest.fn();

  it('goes straight to the usual path when nothing is unsaved', async () => {
    summaryMock.mockResolvedValue(summaryOf([]));
    const run = setup();
    await act(() => run.current(logOut, nothingUnsaved));
    expect(nothingUnsaved).toHaveBeenCalled();
    expect(alertSpy).not.toHaveBeenCalled();
  });

  it('counts set-aside and waiting changes, and Review opens the list without logging out', async () => {
    summaryMock.mockResolvedValue(summaryOf([note()], 2));
    const run = setup();
    await act(() => run.current(logOut, nothingUnsaved));
    expect(alertSpy.mock.calls[0][1]).toBe(
      "3 changes haven't been saved to your account. Logging out erases them from this phone."
    );
    await pressAlertButton('Review changes');
    expect(router.push).toHaveBeenCalledWith('/unsynced-changes');
    expect(logOut).not.toHaveBeenCalled();
    expect(nothingUnsaved).not.toHaveBeenCalled();
  });

  it('logs out only from the destructive option', async () => {
    summaryMock.mockResolvedValue(summaryOf([], 1));
    const run = setup();
    await act(() => run.current(logOut, nothingUnsaved));
    await pressAlertButton('Cancel');
    expect(logOut).not.toHaveBeenCalled();
    await pressAlertButton('Log Out');
    expect(logOut).toHaveBeenCalled();
  });

  it('warns while the phone is offline', async () => {
    onlineManager.setOnline(false);
    summaryMock.mockResolvedValue(summaryOf([], 3));
    const run = setup();
    await act(() => run.current(logOut, nothingUnsaved));
    expect(alertSpy.mock.calls[0][1]).toBe(
      "3 changes haven't been saved to your account. Logging out erases them from this phone."
    );
  });

  it('reads the queue again rather than trusting a cached count', async () => {
    summaryMock.mockResolvedValue(summaryOf([note()]));
    const run = setup();
    await act(() => run.current(logOut, nothingUnsaved));
    summaryMock.mockResolvedValue(summaryOf([]));
    await act(() => run.current(logOut, nothingUnsaved));
    expect(nothingUnsaved).toHaveBeenCalledTimes(1);
  });
});
