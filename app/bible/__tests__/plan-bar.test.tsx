import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { HttpResponse, http } from 'msw';
import type React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ChapterPage } from '@/components/bible/ChapterPage';
import { AudioPlayerProvider } from '@/contexts/AudioPlayerContext';
import { useAuth } from '@/contexts/AuthContext';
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
import { STORAGE_KEYS } from '@/types/bible';
import {
  mockGospelsPlan,
  mockRunId,
  resetMockReadingPlans,
} from '../../../__tests__/mocks/handlers/reading-plans.handlers';
import { server } from '../../../__tests__/mocks/server';
import { deliberatePull, hasPull, pull } from '../../../__tests__/utils/pull-on';
import ChapterScreen from '../[bookId]/[chapterNumber]';

const BASE = 'http://localhost:4000/reading-plans';
const TODAY = '2026-12-08';
const TWO_DAYS_AGO = '2026-12-06';

jest.unmock('@/contexts/ToastContext');

// The divider's own gestures are not under test, and the gesture mock does not have them
jest.mock('@/components/ui/SplitView', () => ({
  SplitView: ({ leftContent }: { leftContent: React.ReactNode }) => leftContent,
}));

jest.mock('expo-router', () => ({
  useIsFocused: () => true,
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

async function startRun(on = TODAY) {
  await fetch(`${BASE}/me`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ slug: 'gospels-in-30-days', today: on }),
  });
}

async function tickDirect(dayNumber: number, position: number) {
  await fetch(`${BASE}/me/${mockRunId(1)}/progress`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ day_number: dayNumber, position, completed: true, today: TODAY }),
  });
}

function planWrites() {
  const writes: string[] = [];
  const listener = ({ request }: { request: Request }) => {
    if (request.method !== 'GET' && request.url.includes('/reading-plans/')) {
      writes.push(`${request.method} ${new URL(request.url).pathname}`);
    }
  };
  server.events.on('request:start', listener);
  return { writes, stop: () => server.events.removeListener('request:start', listener) };
}

beforeEach(() => {
  jest.clearAllMocks();
  resetMockReadingPlans();
  (useAuth as jest.Mock).mockReturnValue({ isAuthenticated: true, user: null, isLoading: false });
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

const deviceInfo = jest.requireMock('@/hooks/use-device-info');
const onAPhone = deviceInfo.useDeviceInfo;
const inSplitView = () => {
  deviceInfo.useDeviceInfo = () => ({
    ...onAPhone(),
    useSplitView: true,
    splitViewMode: 'split',
    setSplitViewMode: jest.fn(),
  });
};
afterEach(() => {
  deviceInfo.useDeviceInfo = onAPhone;
});

const insightIsOpen = () =>
  screen.getByTestId('commentary-view-toggle').props.accessibilityState.selected;

const LINKED: [string, Record<string, string>][] = [
  ['a passage of a plan', { bookId: '40', chapterNumber: '1', plan: mockRunId(1), day: '1' }],
  ['a chapter', { bookId: '43', chapterNumber: '3', tab: 'bible' }],
];

describe('a linked passage, when the reader was last on Insight', () => {
  // First in the file: the stored view is read only once, by the first chapter that opens
  it('opens on its text while the stored view is still being read', async () => {
    await AsyncStorage.setItem(STORAGE_KEYS.ACTIVE_VIEW, 'explanations');
    renderReader(LINKED[0][1]);
    await act(() => new Promise((resolve) => setTimeout(resolve, 100)));

    expect(insightIsOpen()).toBe(false);
  });

  it.each(LINKED)('opens %s on its text', async (_name, params) => {
    const { unmount } = renderReader({ bookId: '43', chapterNumber: '3' });
    fireEvent.press(await screen.findByTestId('commentary-view-toggle'));
    await waitFor(() => expect(insightIsOpen()).toBe(true));
    unmount();

    renderReader(params);
    await waitFor(() => expect(insightIsOpen()).toBe(false));
  });

  it('opens a verse on the insight its link names', async () => {
    const { unmount } = renderReader({ bookId: '43', chapterNumber: '3' });
    fireEvent.press(await screen.findByTestId('commentary-view-toggle'));
    await waitFor(() => expect(insightIsOpen()).toBe(true));
    unmount();

    renderReader({ bookId: '43', chapterNumber: '3', verse: '16', tab: 'summary' });
    await act(() => new Promise((resolve) => setTimeout(resolve, 100)));
    expect(insightIsOpen()).toBe(true);
  });
});

describe('the reader outside a plan', () => {
  it('shows no plan bar and keeps the floating chapter buttons', async () => {
    renderReader({ bookId: '42', chapterNumber: '1' });

    expect(await screen.findByTestId('next-chapter-button')).toBeTruthy();
    expect(screen.queryByTestId('plan-bar')).toBeNull();
    expect(hasPull()).toBe(false);
  });

  it('draws dark status bar icons over its header in the light theme', async () => {
    renderReader({ bookId: '42', chapterNumber: '1' });

    await screen.findByTestId('next-chapter-button');
    expect(screen.UNSAFE_getByType(StatusBar).props.style).toBe('dark');
  });

  it('draws dark status bar icons in the split view too', async () => {
    inSplitView();
    renderReader({ bookId: '42', chapterNumber: '1' });

    expect(await screen.findByTestId('bible-content-panel')).toBeTruthy();
    expect(screen.UNSAFE_getByType(StatusBar).props.style).toBe('dark');
  });

  it('saves no plan progress while a chapter is read', async () => {
    await startRun();
    const watch = planWrites();
    renderReader({ bookId: '42', chapterNumber: '1' });

    fireEvent.press(await screen.findByTestId('next-chapter-button'));
    await new Promise((resolve) => setTimeout(resolve, 50));
    watch.stop();

    expect(watch.writes).toEqual([]);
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

  it.each([
    ['on a phone', () => {}],
    ['in the split view', inSplitView],
  ])(
    'gets its chapter buttons back without losing the place when the run is refused, %s',
    async (_where, layout) => {
      layout();
      let refuse = () => {};
      const refused = new Promise<void>((resolve) => {
        refuse = resolve;
      });
      server.use(
        http.get('*/reading-plans/me/:subscriptionId', async () => {
          await refused;
          return HttpResponse.json({ error: 'NOT_FOUND', message: 'x' }, { status: 404 });
        })
      );
      renderReader(planParams);
      const chapter = await screen.findByTestId('chapter-page-scroll-42-1-bible');
      expect(screen.queryByTestId('next-chapter-button')).toBeNull();

      refuse();
      expect(await screen.findByTestId('next-chapter-button')).toBeTruthy();
      expect(screen.getByTestId('chapter-page-scroll-42-1-bible')).toBe(chapter);
      // Marked, as a passage of a plan is: an unmarked target opens the Verse Insight sheet over it
      const page = screen.UNSAFE_getAllByType(ChapterPage).find((p) => p.props.targetVerse === 5);
      expect(page?.props.markTargetVerse).toBe(true);
    }
  );

  it("names a missed day's reading as this day's, not today's", async () => {
    await startRun(TWO_DAYS_AGO);
    renderReader(planParams);

    expect(await screen.findByText('Luke 1:5-25')).toBeTruthy();
    expect(screen.getByText('2 of 3 in this day’s reading')).toBeTruthy();
    expect(screen.getByLabelText("This day's reading")).toBeTruthy();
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
    // An error toast: the warning mark, not the tick of a success
    expect(screen.UNSAFE_queryByProps({ name: 'alert-circle' })).toBeTruthy();
    expect(screen.UNSAFE_queryByProps({ name: 'checkmark-circle' })).toBeNull();
    expect(router.dismissTo).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
  });

  it('ticks the passage once as read on Next and opens the next passage', async () => {
    await startRun();
    renderReader(planParams);

    fireEvent.press(await screen.findByTestId('plan-bar-next'));

    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith({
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

  it('counts reading in a plan as reading, saving the chapter as the last one read', async () => {
    const saveLastRead = jest.fn();
    (useSaveLastRead as jest.Mock).mockReturnValue({ mutate: saveLastRead });
    (useAuth as jest.Mock).mockReturnValue({
      isAuthenticated: true,
      user: { id: 'user-1' },
      isLoading: false,
    });
    await startRun();
    renderReader(planParams);

    expect(await screen.findByText('Luke 1:5-25')).toBeTruthy();
    expect(saveLastRead).toHaveBeenCalledWith({
      user_id: 'user-1',
      book_id: 42,
      chapter_number: 1,
    });
  });

  it('goes back to the day with Day complete when Done finishes the day', async () => {
    await startRun();
    renderReader({ bookId: '42', chapterNumber: '2', plan: mockRunId(1), day: '2', seg: '1' });

    fireEvent.press(await screen.findByTestId('plan-bar-next'));

    await waitFor(() =>
      expect(router.dismissTo).toHaveBeenCalledWith(
        {
          pathname: '/plans/run/[subscriptionId]',
          params: { subscriptionId: mockRunId(1), day: '2', done: 'day' },
        },
        { withAnchor: true }
      )
    );
  });

  it('goes back to the day with Plan complete when Done finishes the plan', async () => {
    await startRun();
    for (const position of [0, 1, 2]) await tickDirect(1, position);
    for (let day = 2; day <= 29; day++) await tickDirect(day, 1);
    (useBibleTestaments as jest.Mock).mockReturnValue({
      data: [{ id: 42, name: 'Luke', chapterCount: 30, testament: 'NT' }],
      isLoading: false,
    });
    renderReader({ bookId: '42', chapterNumber: '30', plan: mockRunId(1), day: '30', seg: '1' });

    fireEvent.press(await screen.findByTestId('plan-bar-next'));

    await waitFor(() => expect(router.dismissTo).toHaveBeenCalled());
    expect((router.dismissTo as jest.Mock).mock.calls[0][0]).toMatchObject({
      pathname: '/plans/run/[subscriptionId]',
      params: { subscriptionId: mockRunId(1), day: '30', done: 'plan' },
    });
  }, 30000);

  describe('pulled on past the end of its text', () => {
    const passage = mockGospelsPlan.days[0].segments[1];
    const original = { ...passage };
    afterEach(() => {
      Object.assign(passage, original);
    });

    const pullPastEnd = async (chapter: number, says: string) => {
      const text = `chapter-page-scroll-42-${chapter}-bible`;
      await screen.findByTestId('plan-bar-next');
      const scroll = screen.getByTestId(text);
      fireEvent(scroll, 'layout', { nativeEvent: { layout: { height: 700 } } });
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 600));
      });
      fireEvent(scroll, 'contentSizeChange', 390, 300);
      await pull(deliberatePull, { on: text, release: false });
      expect(
        screen.getByTestId('plan-pull-hint', { includeHiddenElements: true })
      ).toHaveTextContent(new RegExp(`${says}$`));
      await pull(deliberatePull, { on: text });
    };

    it('ticks the passage as read and opens the next one', async () => {
      await startRun();
      renderReader(planParams);
      await pullPastEnd(1, 'Next: John 1');

      await waitFor(() =>
        expect(router.push).toHaveBeenCalledWith(
          expect.objectContaining({ params: expect.objectContaining({ bookId: '43', seg: '2' }) })
        )
      );
      expect(router.push).toHaveBeenCalledTimes(1);
      expect(eventsNamed(AnalyticsEvent.READING_PLAN_SEGMENT_COMPLETED)).toHaveLength(1);
    });

    it('waits for a long chapter to be scrolled to its end', async () => {
      await startRun();
      renderReader(planParams);
      const text = 'chapter-page-scroll-42-1-bible';
      await screen.findByTestId('plan-bar-next');
      const scroll = screen.getByTestId(text);
      fireEvent(scroll, 'layout', { nativeEvent: { layout: { height: 700 } } });
      fireEvent(scroll, 'contentSizeChange', 390, 2000);

      await pull(deliberatePull, { on: text, release: false });
      expect(screen.queryByTestId('plan-pull-hint', { includeHiddenElements: true })).toBeNull();
      await pull(deliberatePull, { on: text });
      expect(router.push).not.toHaveBeenCalled();
    });

    it('takes no pull while the reading is being saved', async () => {
      let save = () => {};
      const saved = new Promise<void>((resolve) => {
        save = resolve;
      });
      await startRun();
      server.use(
        http.put(`${BASE}/me/:subscriptionId/progress`, async () => {
          await saved;
        })
      );
      renderReader(planParams);
      await pullPastEnd(1, 'Next: John 1');

      await pull(deliberatePull, { on: 'chapter-page-scroll-42-1-bible', release: false });
      expect(screen.queryByTestId('plan-pull-hint', { includeHiddenElements: true })).toBeNull();

      save();
      await waitFor(() => expect(router.push).toHaveBeenCalledTimes(1));
    });

    it('goes on from the split view too', async () => {
      inSplitView();
      await startRun();
      renderReader(planParams);
      expect(await screen.findByTestId('bible-content-panel')).toBeTruthy();
      await pullPastEnd(1, 'Next: John 1');

      await waitFor(() => expect(router.push).toHaveBeenCalledTimes(1));
    });

    it('goes back to the day with Day complete after the last passage', async () => {
      await startRun();
      renderReader({ bookId: '42', chapterNumber: '2', plan: mockRunId(1), day: '2', seg: '1' });
      await pullPastEnd(2, 'Finish Day 2');

      await waitFor(() =>
        expect(router.dismissTo).toHaveBeenCalledWith(
          {
            pathname: '/plans/run/[subscriptionId]',
            params: { subscriptionId: mockRunId(1), day: '2', done: 'day' },
          },
          { withAnchor: true }
        )
      );
    });

    it('turns to the next chapter of a passage of several, ticking nothing yet', async () => {
      Object.assign(passage, { verse_start: null, verse_end: null, chapter_end: 2 });
      await startRun();
      const watch = planWrites();
      renderReader({ bookId: '42', chapterNumber: '1', plan: mockRunId(1), day: '1', seg: '1' });
      (useBibleTestaments as jest.Mock).mockReturnValue({
        data: Array.from({ length: 42 }, (_, i) => ({
          id: i + 1,
          name: i === 41 ? 'Luke' : `Book ${i + 1}`,
          chapterCount: 24,
          testament: 'NT',
        })),
        isLoading: false,
      });
      await pullPastEnd(1, 'Next: Luke 2');
      expect(await screen.findByLabelText('Select chapter, currently Luke 2')).toBeTruthy();
      expect(screen.getByTestId('plan-bar')).toBeTruthy();
      watch.stop();

      expect(watch.writes).toEqual([]);
      expect(router.push).not.toHaveBeenCalled();
    });
  });
});
