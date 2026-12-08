import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { HttpResponse, http } from 'msw';
import type React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AudioPlayerProvider } from '@/contexts/AudioPlayerContext';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { ToastProvider } from '@/contexts/ToastContext';
import { useActiveTab, useBookProgress, useLastReadPosition, useRecentBooks } from '@/hooks/bible';
import { PlanProgressProvider } from '@/hooks/reading-plans/use-plan-progress';
import { analytics } from '@/lib/analytics/analytics';
import { AnalyticsEvent } from '@/lib/analytics/types';
import { StubAudioEngine } from '@/lib/audio/stubAudioEngine';
import {
  useBibleByLine,
  useBibleChapter,
  useBibleDetailed,
  useBibleSummary,
  useBibleTestaments,
  useSaveLastRead,
  useTopicsSearch,
} from '@/src/api';
import {
  mockRunId,
  resetMockReadingPlans,
} from '../../../__tests__/mocks/handlers/reading-plans.handlers';
import { server } from '../../../__tests__/mocks/server';
import ChapterScreen from '../[bookId]/[chapterNumber]';

const BASE = 'http://localhost:4000/reading-plans';
const TODAY = '2026-12-08';

jest.unmock('@/contexts/ToastContext');

jest.mock('expo-router', () => ({
  useLocalSearchParams: jest.fn(),
  useFocusEffect: jest.fn((effect: () => undefined | (() => void)) => {
    // biome-ignore lint/correctness/useHookAtTopLevel: this mock stands in for a hook
    require('react').useEffect(effect, [effect]);
  }),
  router: {
    push: jest.fn(),
    replace: jest.fn(),
    dismissTo: jest.fn(),
    setParams: jest.fn(),
  },
}));

jest.mock('@/contexts/AuthContext', () => ({
  useAuth: jest.fn(() => ({ isAuthenticated: true, user: null, isLoading: false })),
}));

jest.mock('@/lib/analytics/analytics', () => ({
  analytics: { track: jest.fn() },
}));

jest.mock('@/src/api', () => ({
  useBibleChapter: jest.fn(),
  useSaveLastRead: jest.fn(),
  useBibleTestaments: jest.fn(),
  useBibleSummary: jest.fn(),
  useBibleByLine: jest.fn(),
  useBibleDetailed: jest.fn(),
  usePrefetchNextChapter: jest.fn(),
  usePrefetchPreviousChapter: jest.fn(),
  useTopicsSearch: jest.fn(),
  getUserRecentlyViewedBooksOptions: jest.fn(() => ({
    queryKey: ['user', 'recently-viewed-books'],
    queryFn: jest.fn().mockResolvedValue({ bookIds: [] }),
  })),
  postUserRecentlyViewedBooksSyncMutation: jest.fn(() => ({
    mutationFn: jest.fn().mockResolvedValue({ bookIds: [] }),
  })),
}));

jest.mock('@/hooks/bible', () => ({
  ...jest.requireActual('@/hooks/bible'),
  useActiveTab: jest.fn(),
  useBookProgress: jest.fn(),
  useLastReadPosition: jest.fn(),
  useRecentBooks: jest.fn(),
}));

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(),
  notificationAsync: jest.fn(),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
  NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
}));

jest.mock('@react-native-community/netinfo', () => ({
  addEventListener: jest.fn(() => jest.fn()),
  fetch: jest.fn(() => Promise.resolve({ isInternetReachable: true })),
}));

const track = analytics.track as jest.Mock;
const eventsNamed = (name: AnalyticsEvent) => track.mock.calls.filter(([event]) => event === name);

function renderReader(params: Record<string, string>) {
  (useLocalSearchParams as jest.Mock).mockReturnValue(params);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(<ChapterScreen />, {
    wrapper: ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={client}>
        <PlanProgressProvider today={() => TODAY}>
          <ThemeProvider>
            <SafeAreaProvider
              initialMetrics={{
                frame: { x: 0, y: 0, width: 390, height: 844 },
                insets: { top: 47, left: 0, right: 0, bottom: 34 },
              }}
            >
              <ToastProvider>
                <AudioPlayerProvider engine={new StubAudioEngine()}>{children}</AudioPlayerProvider>
              </ToastProvider>
            </SafeAreaProvider>
          </ThemeProvider>
        </PlanProgressProvider>
      </QueryClientProvider>
    ),
  });
}

async function startRun() {
  await fetch(`${BASE}/me`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ slug: 'gospels-in-30-days', today: TODAY }),
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  resetMockReadingPlans();
  (useActiveTab as jest.Mock).mockReturnValue({ activeTab: 'summary', setActiveTab: jest.fn() });
  (useSaveLastRead as jest.Mock).mockReturnValue({ mutate: jest.fn() });
  (useBibleTestaments as jest.Mock).mockReturnValue({
    data: [{ id: 42, name: 'Luke', chapterCount: 24, testament: 'NT' }],
    isLoading: false,
  });
  (useBookProgress as jest.Mock).mockReturnValue({
    progress: { percentage: 4, currentChapter: 1, totalChapters: 24 },
  });
  (useRecentBooks as jest.Mock).mockReturnValue({ recentBooks: [], addRecentBook: jest.fn() });
  (useLastReadPosition as jest.Mock).mockReturnValue({ savePosition: jest.fn() });
  (useBibleChapter as jest.Mock).mockReturnValue({
    data: {
      bookId: 42,
      bookName: 'Luke',
      chapterNumber: 1,
      title: 'Luke 1',
      testament: 'NT',
      sections: [
        {
          subtitle: 'Introduction',
          startVerse: 1,
          endVerse: 25,
          verses: [{ verseNumber: 5, text: 'In the days of Herod, king of Judea.' }],
        },
      ],
    },
    isLoading: false,
  });
  for (const hook of [useBibleSummary, useBibleByLine, useBibleDetailed, useTopicsSearch]) {
    (hook as jest.Mock).mockReturnValue({ data: undefined, isLoading: false });
  }
});

describe('the reader outside a plan', () => {
  it('shows no plan bar and keeps the floating chapter buttons', async () => {
    renderReader({ bookId: '42', chapterNumber: '1' });

    expect(await screen.findByTestId('next-chapter-button')).toBeTruthy();
    expect(screen.queryByTestId('plan-bar')).toBeNull();
  });
});

describe('the reader opened from a plan', () => {
  const planParams = {
    bookId: '42',
    chapterNumber: '1',
    plan: mockRunId(1),
    day: '1',
    seg: '1',
    verse: '5',
    endVerse: '25',
  };

  it('shows the passage and its place in the day, without the floating chapter buttons', async () => {
    await startRun();
    renderReader(planParams);

    expect(await screen.findByText('Luke 1:5-25')).toBeTruthy();
    expect(screen.getByText('2 of 3 in today’s reading')).toBeTruthy();
    expect(screen.queryByTestId('next-chapter-button')).toBeNull();
    expect(screen.queryByTestId('previous-chapter-button')).toBeNull();
  });

  it('says a failed Next was not saved, with the alert icon, and stays on the passage', async () => {
    await startRun();
    server.use(
      http.put(`${BASE}/me/:subscriptionId/progress`, () =>
        HttpResponse.json(
          { error: 'INTERNAL_SERVER_ERROR', message: 'An unexpected error occurred' },
          { status: 500 }
        )
      )
    );
    renderReader(planParams);

    fireEvent.press(await screen.findByTestId('plan-bar-next'));

    expect(
      await screen.findByText("Couldn't save your check. It has been undone, so try again.")
    ).toBeTruthy();
    expect(screen.UNSAFE_queryByProps({ name: 'alert-circle' })).toBeTruthy();
    expect(screen.UNSAFE_queryByProps({ name: 'checkmark-circle' })).toBeNull();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('ticks the passage once as read on Next and opens the next passage in its place', async () => {
    await startRun();
    renderReader(planParams);

    fireEvent.press(await screen.findByTestId('plan-bar-next'));

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith({
        pathname: '/bible/[bookId]/[chapterNumber]',
        params: { bookId: '43', chapterNumber: '1', plan: mockRunId(1), day: '1', seg: '2' },
      })
    );
    expect(eventsNamed(AnalyticsEvent.READING_PLAN_SEGMENT_COMPLETED)).toEqual([
      [
        AnalyticsEvent.READING_PLAN_SEGMENT_COMPLETED,
        { slug: 'gospels-in-30-days', day: 1, position: 1, how: 'read' },
      ],
    ]);
  });
});
