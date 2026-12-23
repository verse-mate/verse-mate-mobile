/**
 * Tests for Highlights Screen
 *
 * Tests grouping, collapsible groups, navigation, authentication,
 * empty state, and pull-to-refresh functionality.
 *
 * @see Task Group 6.1: Focused tests for highlights screen
 * @see app/highlights.tsx
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import type React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import HighlightsScreen from '@/app/highlights';
import { useAuth } from '@/contexts/AuthContext';
import { useHighlights } from '@/hooks/bible/use-highlights';

// Mock dependencies
jest.mock('expo-router', () => ({
  router: {
    push: jest.fn(),
    back: jest.fn(),
  },
}));

jest.mock('@/contexts/AuthContext');
jest.mock('@/hooks/bible/use-highlights');
jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn().mockResolvedValue(undefined),
  ImpactFeedbackStyle: {
    Light: 'light',
  },
}));

// Mock safe area context to ensure it renders children
jest.mock('react-native-safe-area-context', () => {
  return {
    SafeAreaProvider: jest.fn(({ children }) => children),
    SafeAreaView: jest.fn(({ children }) => children),
    useSafeAreaInsets: jest.fn(() => ({ top: 0, right: 0, bottom: 0, left: 0 })),
  };
});

// Mock AutoHighlightSettings to prevent network requests
jest.mock('@/components/settings/AutoHighlightSettings', () => ({
  AutoHighlightSettings: () => null,
}));

const mockUseAuth = useAuth as jest.MockedFunction<typeof useAuth>;
const mockUseHighlights = useHighlights as jest.MockedFunction<typeof useHighlights>;

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: false },
    mutations: { retry: false },
  },
});

function renderWithProviders(component: React.ReactElement) {
  return render(
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>{component}</QueryClientProvider>
    </SafeAreaProvider>
  );
}

describe('HighlightsScreen', () => {
  const mockUser = { id: 'test-user-123', email: 'test@example.com' };

  beforeEach(() => {
    jest.clearAllMocks();
    queryClient.clear();
  });

  describe('Grouping by book and chapter', () => {
    it('should group highlights by book and chapter', async () => {
      mockUseAuth.mockReturnValue({
        user: mockUser,
        isAuthenticated: true,
        isLoading: false,
      } as any);

      mockUseHighlights.mockReturnValue({
        allHighlights: [
          {
            highlight_id: 1,
            user_id: 'test-user-123',
            chapter_id: 1001, // Genesis 1
            book_id: 1,
            chapter_number: 1,
            start_verse: 1,
            end_verse: 1,
            color: 'yellow',
            start_char: 0,
            end_char: 50,
            selected_text: 'In the beginning God created the heavens',
            created_at: '2025-01-01T00:00:00Z',
            updated_at: '2025-01-01T00:00:00Z',
          },
          {
            highlight_id: 2,
            user_id: 'test-user-123',
            chapter_id: 1001, // Genesis 1
            book_id: 1,
            chapter_number: 1,
            start_verse: 3,
            end_verse: 5,
            color: 'green',
            start_char: 0,
            end_char: 200,
            selected_text: 'And God said, Let there be light',
            created_at: '2025-01-02T00:00:00Z',
            updated_at: '2025-01-02T00:00:00Z',
          },
          {
            highlight_id: 3,
            user_id: 'test-user-123',
            chapter_id: 43003, // John 3
            book_id: 43,
            chapter_number: 3,
            start_verse: 16,
            end_verse: 16,
            color: 'blue',
            start_char: 0,
            end_char: 100,
            selected_text: 'For God so loved the world',
            created_at: '2025-01-03T00:00:00Z',
            updated_at: '2025-01-03T00:00:00Z',
          },
        ],
        chapterHighlights: [],
        isFetchingHighlights: false,
        isAddingHighlight: false,
        isUpdatingHighlight: false,
        isDeletingHighlight: false,
        isHighlighted: jest.fn(),
        addHighlight: jest.fn(),
        addHighlights: jest.fn(),
        updateHighlightColor: jest.fn(),
        deleteHighlight: jest.fn(),
        deleteHighlights: jest.fn(),
        loadAllHighlights: jest.fn(),
        refetchHighlights: jest.fn(),
      });

      renderWithProviders(<HighlightsScreen />);

      await waitFor(() => {
        // Should have 2 groups (Genesis 1 and John 3)
        expect(screen.getByTestId('chapter-group-1-1')).toBeTruthy();
        expect(screen.getByTestId('chapter-group-43-3')).toBeTruthy();

        // Genesis 1 group should show title and badge separately
        expect(screen.getByText('Genesis 1')).toBeTruthy();
        expect(screen.getByText('2')).toBeTruthy();

        // John 3 group should show title and badge separately
        expect(screen.getByText('John 3')).toBeTruthy();
        expect(screen.getByText('1')).toBeTruthy();
      });
    });
  });

  describe('Navigation to chapter highlights', () => {
    it('should navigate to chapter highlights list on press', async () => {
      mockUseAuth.mockReturnValue({
        user: mockUser,
        isAuthenticated: true,
        isLoading: false,
      } as any);

      mockUseHighlights.mockReturnValue({
        allHighlights: [
          {
            highlight_id: 1,
            user_id: 'test-user-123',
            chapter_id: 1001, // Genesis 1
            book_id: 1,
            chapter_number: 1,
            start_verse: 1,
            end_verse: 1,
            color: 'yellow',
            start_char: 0,
            end_char: 50,
            selected_text: 'In the beginning',
            created_at: '2025-01-01T00:00:00Z',
            updated_at: '2025-01-01T00:00:00Z',
          },
        ],
        chapterHighlights: [],
        isFetchingHighlights: false,
        isAddingHighlight: false,
        isUpdatingHighlight: false,
        isDeletingHighlight: false,
        isHighlighted: jest.fn(),
        addHighlight: jest.fn(),
        addHighlights: jest.fn(),
        updateHighlightColor: jest.fn(),
        deleteHighlight: jest.fn(),
        deleteHighlights: jest.fn(),
        loadAllHighlights: jest.fn(),
        refetchHighlights: jest.fn(),
      });

      const { getByTestId } = renderWithProviders(<HighlightsScreen />);

      await waitFor(() => {
        expect(getByTestId('chapter-group-1-1')).toBeTruthy();
      });

      // Press the chapter group
      fireEvent.press(getByTestId('chapter-group-1-1'));

      // Should navigate to the chapter highlights screen
      await waitFor(() => {
        expect(router.push).toHaveBeenCalledWith({
          pathname: '/highlights/[bookId]/[chapterNumber]',
          params: {
            bookId: '1',
            chapterNumber: '1',
            bookName: 'Genesis',
          },
        });
      });
    });
  });

  describe('Highlight all runs', () => {
    it('shows one card per run beside the chapter cards of hand highlights, and opens the run', async () => {
      mockUseAuth.mockReturnValue({
        user: mockUser,
        isAuthenticated: true,
        isLoading: false,
      } as any);
      const light = (id: number, chapter: number, at: string) => ({
        highlight_id: id,
        user_id: 'test-user-123',
        chapter_id: 1000 + chapter,
        book_id: 1,
        chapter_number: chapter,
        start_verse: 3,
        end_verse: 3,
        color: 'pink',
        start_char: 30,
        end_char: 35,
        selected_text: 'light',
        created_at: at,
        updated_at: at,
      });
      mockUseHighlights.mockReturnValue({
        allHighlights: [
          light(11, 1, '2026-12-23T16:18:50.05Z'),
          light(12, 1, '2026-12-23T16:18:50.12Z'),
          light(13, 44, '2026-12-23T16:18:50.23Z'),
          {
            ...light(20, 1, '2026-12-20T10:00:00Z'),
            color: 'yellow',
            selected_text: 'In the beginning',
          },
        ],
        chapterHighlights: [],
        isFetchingHighlights: false,
        isAddingHighlight: false,
        isUpdatingHighlight: false,
        isDeletingHighlight: false,
        isHighlighted: jest.fn(),
        addHighlight: jest.fn(),
        addHighlights: jest.fn(),
        updateHighlightColor: jest.fn(),
        deleteHighlight: jest.fn(),
        deleteHighlights: jest.fn(),
        loadAllHighlights: jest.fn(),
        refetchHighlights: jest.fn(),
      } as any);

      renderWithProviders(<HighlightsScreen />);

      expect(screen.getByTestId('run-group-11')).toBeTruthy();
      expect(screen.getByText('“light” in Genesis')).toBeTruthy();
      expect(screen.getByText('3')).toBeTruthy();
      expect(screen.getByTestId('chapter-group-1-1')).toBeTruthy();
      expect(screen.getByText('1')).toBeTruthy();
      expect(screen.queryByTestId('chapter-group-1-44')).toBeNull();

      fireEvent.press(screen.getByTestId('run-group-11'));
      await waitFor(() => {
        expect(router.push).toHaveBeenCalledWith({
          pathname: '/highlights/[bookId]/[chapterNumber]',
          params: { bookId: '1', chapterNumber: '1', bookName: 'Genesis', run: '11' },
        });
      });
    });
  });

  describe('Unauthenticated auto-highlights access', () => {
    it('should show auto-highlights section when not authenticated', () => {
      mockUseAuth.mockReturnValue({
        user: null,
        isAuthenticated: false,
        isLoading: false,
      } as any);

      mockUseHighlights.mockReturnValue({
        allHighlights: [],
        chapterHighlights: [],
        isFetchingHighlights: false,
        isAddingHighlight: false,
        isUpdatingHighlight: false,
        isDeletingHighlight: false,
        isHighlighted: jest.fn(),
        addHighlight: jest.fn(),
        addHighlights: jest.fn(),
        updateHighlightColor: jest.fn(),
        deleteHighlight: jest.fn(),
        deleteHighlights: jest.fn(),
        loadAllHighlights: jest.fn(),
        refetchHighlights: jest.fn(),
      });

      renderWithProviders(<HighlightsScreen />);

      expect(screen.getByText('Auto-Highlights')).toBeTruthy();
      expect(screen.getByTestId('highlights-back-button')).toBeTruthy();
      expect(screen.queryByText('Please login to view your highlights')).toBeNull();
    });

    it('should allow navigating back from auto-highlights view', async () => {
      mockUseAuth.mockReturnValue({
        user: null,
        isAuthenticated: false,
        isLoading: false,
      } as any);

      mockUseHighlights.mockReturnValue({
        allHighlights: [],
        chapterHighlights: [],
        isFetchingHighlights: false,
        isAddingHighlight: false,
        isUpdatingHighlight: false,
        isDeletingHighlight: false,
        isHighlighted: jest.fn(),
        addHighlight: jest.fn(),
        addHighlights: jest.fn(),
        updateHighlightColor: jest.fn(),
        deleteHighlight: jest.fn(),
        deleteHighlights: jest.fn(),
        loadAllHighlights: jest.fn(),
        refetchHighlights: jest.fn(),
      });

      const { getByTestId } = renderWithProviders(<HighlightsScreen />);

      fireEvent.press(getByTestId('highlights-back-button'));

      await waitFor(() => {
        expect(router.back).toHaveBeenCalled();
      });
    });
  });

  describe('Empty state rendering', () => {
    it('should show empty state when no highlights exist', async () => {
      mockUseAuth.mockReturnValue({
        user: mockUser,
        isAuthenticated: true,
        isLoading: false,
      } as any);

      mockUseHighlights.mockReturnValue({
        allHighlights: [],
        chapterHighlights: [],
        isFetchingHighlights: false,
        isAddingHighlight: false,
        isUpdatingHighlight: false,
        isDeletingHighlight: false,
        isHighlighted: jest.fn(),
        addHighlight: jest.fn(),
        addHighlights: jest.fn(),
        updateHighlightColor: jest.fn(),
        deleteHighlight: jest.fn(),
        deleteHighlights: jest.fn(),
        loadAllHighlights: jest.fn(),
        refetchHighlights: jest.fn(),
      });

      renderWithProviders(<HighlightsScreen />);

      await waitFor(() => {
        expect(screen.getByText('No highlights yet')).toBeTruthy();
        expect(screen.getByText('Start highlighting verses to see them here.')).toBeTruthy();
      });
    });
  });

  describe('Loading state', () => {
    it('should show loading indicator during initial fetch', () => {
      mockUseAuth.mockReturnValue({
        user: mockUser,
        isAuthenticated: true,
        isLoading: false,
      } as any);

      mockUseHighlights.mockReturnValue({
        allHighlights: [],
        chapterHighlights: [],
        isFetchingHighlights: true,
        isAddingHighlight: false,
        isUpdatingHighlight: false,
        isDeletingHighlight: false,
        isHighlighted: jest.fn(),
        addHighlight: jest.fn(),
        addHighlights: jest.fn(),
        updateHighlightColor: jest.fn(),
        deleteHighlight: jest.fn(),
        deleteHighlights: jest.fn(),
        loadAllHighlights: jest.fn(),
        refetchHighlights: jest.fn(),
      });

      renderWithProviders(<HighlightsScreen />);

      expect(screen.getByTestId('highlights-loading')).toBeTruthy();
    });
  });
});
