/**
 * Tests for NotesModal Component
 *
 * Focused tests for notes modal display and note management.
 * Tests cover critical behaviors: empty state, existing notes display, add note form.
 *
 * @see Task Group 5.1: Write 2-8 focused tests for NotesModal component
 */

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NotesModal } from '@/components/bible/NotesModal';
import { ThemeProvider } from '@/contexts/ThemeContext';
import { ToastProvider } from '@/contexts/ToastContext';
import { useNotes } from '@/hooks/bible/use-notes';
import type { Note } from '@/types/notes';

// Mock useNotes hook
jest.mock('@/hooks/bible/use-notes');

// Mock Safe Area Context
jest.mock('react-native-safe-area-context', () => {
  return {
    SafeAreaProvider: jest.fn(({ children }) => children),
    SafeAreaView: jest.fn(({ children }) => children),
    useSafeAreaInsets: jest.fn(() => ({ top: 0, right: 0, bottom: 0, left: 0 })),
  };
});

// Mock haptics
jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn().mockResolvedValue(undefined),
  ImpactFeedbackStyle: {
    Light: 'light',
  },
}));

const renderWithTheme = (component: React.ReactElement) => {
  return render(
    <SafeAreaProvider>
      <ThemeProvider>
        <ToastProvider>{component}</ToastProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
};

describe('NotesModal', () => {
  const mockOnClose = jest.fn();
  const mockOnNotePress = jest.fn();
  const mockOnEditNote = jest.fn();
  const mockAddNote = jest.fn().mockResolvedValue(undefined);
  const mockDeleteNote = jest.fn();
  const mockGetNotesByChapter = jest.fn();

  const defaultProps = {
    visible: true,
    bookId: 1,
    chapterNumber: 1,
    bookName: 'Genesis',
    onClose: mockOnClose,
    onNotePress: mockOnNotePress,
    onEditNote: mockOnEditNote,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    (useNotes as jest.Mock).mockReturnValue({
      addNote: mockAddNote,
      getNotesByChapter: mockGetNotesByChapter.mockReturnValue([]),
      isAddingNote: false,
      deleteNote: mockDeleteNote,
    });
  });

  it('should show add-only UI when chapter has no notes', () => {
    renderWithTheme(<NotesModal {...defaultProps} />);

    expect(screen.getByText('Notes for Genesis 1')).toBeTruthy();
    // Nothing saved on the chapter: no notes list, only the field
    expect(screen.queryByText('Notes on this chapter')).toBeNull();
    expect(screen.getByText('Add New Note')).toBeTruthy();
    expect(screen.getByPlaceholderText('Write your note here...')).toBeTruthy();
  });

  it("should list the chapter's saved notes, so a filled notes icon leads to them", () => {
    const mockNotes: Note[] = [
      {
        note_id: 'note-1',
        content: 'First note content',
        created_at: '2025-01-01T12:00:00Z',
        updated_at: '2025-01-01T12:00:00Z',
        chapter_number: 1,
        book_id: 1,
        book_name: 'Genesis',
        verse_number: null,
      },
      {
        note_id: 'note-2',
        content: 'Second note content',
        created_at: '2025-01-01T13:00:00Z',
        updated_at: '2025-01-01T13:00:00Z',
        chapter_number: 1,
        book_id: 1,
        book_name: 'Genesis',
        verse_number: null,
      },
    ];

    mockGetNotesByChapter.mockReturnValue(mockNotes);

    renderWithTheme(<NotesModal {...defaultProps} />);

    expect(screen.getByText('Notes on this chapter')).toBeTruthy();
    expect(screen.getByText('First note content')).toBeTruthy();
    expect(screen.getByText('Second note content')).toBeTruthy();
    expect(screen.getByText('Add New Note')).toBeTruthy();
  });

  it('should call addNote when Add Note button is pressed', async () => {
    renderWithTheme(<NotesModal {...defaultProps} />);

    const textarea = screen.getByPlaceholderText('Write your note here...');
    const addButton = screen.getByText('Add Note');

    // Type in textarea
    fireEvent.changeText(textarea, 'New note content');

    // Press add button
    await act(async () => {
      fireEvent.press(addButton);
    });

    await waitFor(() => {
      expect(mockAddNote).toHaveBeenCalledWith(1, 1, 'New note content', undefined);
    });
  });

  it('writes the note on a verse when opened from a selection', async () => {
    renderWithTheme(
      <NotesModal {...defaultProps} verse={{ verseNumber: 5, quote: 'the Light shines' }} />
    );

    expect(screen.getByText('Note on verse 5')).toBeTruthy();
    expect(screen.getByTestId('note-verse-quote')).toBeTruthy();
    fireEvent.changeText(screen.getByPlaceholderText('Write your note here...'), 'On the light');
    await act(async () => {
      fireEvent.press(screen.getByText('Add Note'));
    });
    await waitFor(() => {
      expect(mockAddNote).toHaveBeenCalledWith(1, 1, 'On the light', 5);
    });
  });

  it('lists a note added here once, while its saved copy still has a temporary id', async () => {
    // useNotes puts a `temp-` copy in the saved list while the note saves, then addNote resolves
    // with the server's id. The drawer used to keep its own copy as well, so both were listed.
    const pending: Note = {
      note_id: 'temp-1700000000000',
      content: 'New note content',
      created_at: '2025-01-01T12:00:00Z',
      updated_at: '2025-01-01T12:00:00Z',
      chapter_number: 1,
      book_id: 1,
      book_name: 'Genesis',
      verse_number: null,
    };
    mockAddNote.mockImplementationOnce(async () => {
      mockGetNotesByChapter.mockReturnValue([pending]);
      return { ...pending, note_id: 'server-1', book_name: '' };
    });

    renderWithTheme(<NotesModal {...defaultProps} />);
    fireEvent.changeText(
      screen.getByPlaceholderText('Write your note here...'),
      'New note content'
    );
    await act(async () => {
      fireEvent.press(screen.getByText('Add Note'));
    });

    await waitFor(() => {
      expect(screen.getAllByText('New note content')).toHaveLength(1);
    });
  });

  it('offers no options on a note until it is saved and has its own id', async () => {
    const note: Note = {
      note_id: 'saving-1700000000000-1',
      content: 'Still saving',
      created_at: '2025-01-01T12:00:00Z',
      updated_at: '2025-01-01T12:00:00Z',
      chapter_number: 1,
      book_id: 1,
      book_name: 'Genesis',
      verse_number: null,
    };
    mockGetNotesByChapter.mockReturnValue([note]);
    const { unmount } = renderWithTheme(<NotesModal {...defaultProps} />);

    await act(async () => {
      fireEvent.press(screen.getByLabelText('More options'));
    });
    expect(screen.queryByText('Note Options')).toBeNull();

    unmount();
    mockGetNotesByChapter.mockReturnValue([{ ...note, note_id: 'server-1' }]);
    renderWithTheme(<NotesModal {...defaultProps} />);
    await act(async () => {
      fireEvent.press(screen.getByLabelText('More options'));
    });
    expect(screen.getByText('Note Options')).toBeTruthy();
  });

  it('offers options on a note written offline, while another note saves', async () => {
    mockGetNotesByChapter.mockReturnValue([
      {
        note_id: 'temp-1700000000000',
        content: 'Written offline',
        created_at: '2025-01-01T12:00:00Z',
        updated_at: '2025-01-01T12:00:00Z',
        chapter_number: 1,
        book_id: 1,
        book_name: 'Genesis',
        verse_number: null,
      },
    ]);
    (useNotes as jest.Mock).mockReturnValue({
      addNote: mockAddNote,
      getNotesByChapter: mockGetNotesByChapter,
      isAddingNote: true,
      deleteNote: mockDeleteNote,
    });
    renderWithTheme(<NotesModal {...defaultProps} />);

    await act(async () => {
      fireEvent.press(screen.getByLabelText('More options'));
    });
    expect(screen.getByText('Note Options')).toBeTruthy();
  });

  it('should not call addNote when textarea is empty', async () => {
    renderWithTheme(<NotesModal {...defaultProps} />);

    const addButton = screen.getByText('Add Note');

    // Press button without typing anything
    await act(async () => {
      fireEvent.press(addButton);
    });

    // addNote should not be called
    expect(mockAddNote).not.toHaveBeenCalled();
  });

  it('should display character counter when approaching limit', () => {
    renderWithTheme(<NotesModal {...defaultProps} />);

    const textarea = screen.getByPlaceholderText('Write your note here...');

    // Type content that exceeds threshold (4500 chars)
    fireEvent.changeText(textarea, 'A'.repeat(4600));

    // Counter should be visible
    expect(screen.getByText('4600 / 5000 characters')).toBeTruthy();
  });

  it('should call onClose when close button is pressed', () => {
    renderWithTheme(<NotesModal {...defaultProps} />);

    const closeButton = screen.getByTestId('close-button');
    fireEvent.press(closeButton);

    expect(mockOnClose).toHaveBeenCalledTimes(1);
  });

  it('should clear textarea after successful note addition', async () => {
    renderWithTheme(<NotesModal {...defaultProps} />);

    const textarea = screen.getByPlaceholderText('Write your note here...');
    const addButton = screen.getByText('Add Note');

    // Type in textarea
    fireEvent.changeText(textarea, 'Test note');

    // Press add button
    await act(async () => {
      fireEvent.press(addButton);
    });

    await waitFor(() => {
      // Textarea should be cleared
      expect(textarea.props.value).toBe('');
    });
  });
});
