import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ChapterPage } from '@/components/bible/ChapterPage';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { ToastProvider } from '@/contexts/ToastContext';
import { useBibleByLine, useBibleChapter, useBibleSummary } from '@/src/api';

jest.mock('@/src/api/hooks', () => ({
  useBibleChapter: jest.fn(),
  useBibleSummary: jest.fn(),
  useBibleByLine: jest.fn(),
}));

jest.mock('@/hooks/bible/use-notes', () => ({
  useNotes: jest.fn(() => ({
    notes: [],
    addNote: jest.fn(),
    updateNote: jest.fn(),
    deleteNote: jest.fn(),
    getNotesByChapter: jest.fn(() => []),
    hasNotes: jest.fn(() => false),
    isDeletingNote: false,
  })),
}));

jest.mock('@/contexts/BibleInteractionContext', () => ({
  useBibleInteraction: jest.fn(() => ({
    chapterHighlights: [],
    autoHighlights: [],
    addHighlight: jest.fn(),
    updateHighlightColor: jest.fn(),
    deleteHighlight: jest.fn(),
    openVerseTooltip: jest.fn(),
    closeAll: jest.fn(),
    openAutoHighlightTooltip: jest.fn(),
    openHighlightSelection: jest.fn(),
    openHighlightEditMenu: jest.fn(),
  })),
}));

jest.mock('@/contexts/AuthContext', () => ({
  useAuth: jest.fn(() => ({
    isAuthenticated: true,
    user: { id: 'test-user' },
    isLoading: false,
  })),
}));

jest.mock('@react-native-community/netinfo', () => ({
  addEventListener: jest.fn(() => jest.fn()),
  fetch: jest.fn(() => Promise.resolve({ isInternetReachable: true })),
}));

jest.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: jest.fn(({ children }) => children),
  SafeAreaView: jest.fn(({ children }) => children),
  useSafeAreaInsets: jest.fn(() => ({ top: 0, right: 0, bottom: 0, left: 0 })),
}));

jest.mock('@/components/bible/SkeletonLoader', () => ({
  SkeletonLoader: () => {
    const { Text } = require('react-native');
    return <Text testID="skeleton-loader">Loading...</Text>;
  },
}));

jest.mock('@/components/bible/ChapterReader', () => ({
  ChapterReader: ({
    explanationsOnly,
    onContentLayout,
  }: {
    explanationsOnly?: boolean;
    onContentLayout?: (
      positions: Record<number, number>,
      layouts: Record<number, { y: number; height: number }>
    ) => void;
  }) => {
    const { useEffect } = require('react');
    const { Text } = require('react-native');
    const { useTextVisibility } = require('@/contexts/TextVisibilityContext');
    const { visibleYRange } = useTextVisibility();
    useEffect(() => {
      if (explanationsOnly) return;
      const layouts = mockBlocks();
      const positions = Object.fromEntries(
        Object.entries(layouts).map(([verse, block]) => [verse, block.y])
      );
      onContentLayout?.(positions, layouts);
    }, [explanationsOnly, onContentLayout]);
    return (
      <Text testID={explanationsOnly ? 'reader-range-insight' : 'reader-range-bible'}>
        {visibleYRange ? `range:${visibleYRange.startY}` : 'range:none'}
      </Text>
    );
  },
}));

jest.mock('@/components/bible/StudyPanel', () => ({
  StudyPanel: () => {
    const { Text } = require('react-native');
    return <Text testID="study-panel">StudyPanel</Text>;
  },
}));

jest.mock('@/components/bible/NotesModal', () => ({
  NotesModal: ({ visible }: any) => {
    const { Text } = require('react-native');
    return visible ? <Text>NotesModal</Text> : null;
  },
}));
jest.mock('@/components/bible/NoteViewModal', () => ({
  NoteViewModal: ({ visible }: any) => {
    const { Text } = require('react-native');
    return visible ? <Text>NoteViewModal</Text> : null;
  },
}));
jest.mock('@/components/bible/NoteEditModal', () => ({
  NoteEditModal: ({ visible }: any) => {
    const { Text } = require('react-native');
    return visible ? <Text>NoteEditModal</Text> : null;
  },
}));
jest.mock('@/components/bible/DeleteConfirmationModal', () => ({
  DeleteConfirmationModal: ({ visible }: any) => {
    const { Text } = require('react-native');
    return visible ? <Text>DeleteConfirmationModal</Text> : null;
  },
}));

const mockUseBibleChapter = useBibleChapter as jest.MockedFunction<typeof useBibleChapter>;
const mockUseBibleSummary = useBibleSummary as jest.MockedFunction<typeof useBibleSummary>;
const mockUseBibleByLine = useBibleByLine as jest.MockedFunction<typeof useBibleByLine>;

let mockBlocks: () => Record<number, { y: number; height: number }> = () => ({});

const CHAPTER = {
  bookId: 42,
  chapterNumber: 1,
  bookName: 'Luke',
  title: 'Luke 1',
  sections: [
    {
      startVerse: 1,
      endVerse: 20,
      subtitle: null,
      verses: [{ verseNumber: 1, text: 'Many have undertaken to compile a narrative.' }],
    },
  ],
};

const VIEWPORT = 800;

function renderPage(props: { passageEndVerse?: number; onPassageEnd?: () => void }) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <ToastProvider>
            <ChapterPage
              bookId={42}
              chapterNumber={1}
              activeTab="summary"
              activeView="bible"
              {...props}
            />
          </ToastProvider>
        </ThemeProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
  const pane = screen.getByTestId('chapter-page-scroll-42-1-bible');
  fireEvent(pane, 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width: 390, height: VIEWPORT } },
  });
  act(() => {
    jest.advanceTimersByTime(3000);
  });
  return pane;
}

const scrolledTo = (y: number) => ({
  nativeEvent: {
    contentOffset: { x: 0, y },
    contentSize: { width: 390, height: 3000 },
    layoutMeasurement: { width: 390, height: VIEWPORT },
  },
});

function scroll(pane: ReturnType<typeof screen.getByTestId>, y: number) {
  act(() => {
    jest.advanceTimersByTime(1000);
  });
  fireEvent.scroll(pane, scrolledTo(y));
  act(() => {
    jest.advanceTimersByTime(1000);
  });
}

describe('ChapterPage: a plan passage ticks when its end is on screen', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockBlocks = () => ({
      1: { y: 0, height: 400 },
      5: { y: 400, height: 600 },
      13: { y: 1080, height: 500 },
    });
    mockUseBibleChapter.mockReturnValue({
      data: CHAPTER,
      isLoading: false,
      isPlaceholderData: false,
      error: null,
      isError: false,
      isSuccess: true,
    } as any);
    mockUseBibleSummary.mockReturnValue({ data: null, isLoading: false, error: null } as any);
    mockUseBibleByLine.mockReturnValue({ data: null, isLoading: false, error: null } as any);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('ticks once the end of the block holding the last verse is in view, not before', () => {
    const onPassageEnd = jest.fn();
    const pane = renderPage({ passageEndVerse: 8, onPassageEnd });

    scroll(pane, 150);
    expect(onPassageEnd).not.toHaveBeenCalled();

    scroll(pane, 230);
    expect(onPassageEnd).toHaveBeenCalled();
  });

  it('ticks a passage that ends in the last block of the chapter', () => {
    const onPassageEnd = jest.fn();
    const pane = renderPage({ passageEndVerse: 20, onPassageEnd });

    scroll(pane, 700);
    expect(onPassageEnd).not.toHaveBeenCalled();

    scroll(pane, 800);
    expect(onPassageEnd).toHaveBeenCalled();
  });

  it('ticks a short passage already on screen once the page is laid out', () => {
    const onPassageEnd = jest.fn();
    renderPage({ passageEndVerse: 3, onPassageEnd });

    expect(onPassageEnd).toHaveBeenCalled();
  });

  it('never ticks without a passage end, even at the bottom of the chapter', () => {
    const onPassageEnd = jest.fn();
    const pane = renderPage({ onPassageEnd });

    scroll(pane, 2200);
    expect(onPassageEnd).not.toHaveBeenCalled();
  });

  it('leaves the reading window alone at the end of a drag outside a plan', () => {
    const pane = renderPage({});

    fireEvent(pane, 'scrollEndDrag', scrolledTo(1200));
    fireEvent(pane, 'momentumScrollEnd', scrolledTo(1200));
    act(() => {
      jest.advanceTimersByTime(500);
    });

    expect(screen.getByTestId('reader-range-bible').props.children).toBe('range:none');
  });

  it('moves the reading window at the end of a drag in a plan, so the end is checked there', () => {
    const onPassageEnd = jest.fn();
    const pane = renderPage({ passageEndVerse: 8, onPassageEnd });

    fireEvent(pane, 'scrollEndDrag', scrolledTo(300));
    act(() => {
      jest.advanceTimersByTime(500);
    });

    expect(screen.getByTestId('reader-range-bible').props.children).toBe('range:300');
    expect(onPassageEnd).toHaveBeenCalled();
  });
});
