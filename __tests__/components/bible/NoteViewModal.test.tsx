/**
 * Tests for NoteViewModal Component
 *
 * Focused tests for note view modal display and actions.
 * Tests cover critical behaviors: content display, close button.
 *
 * @see Task Group 5.3: Write 2-8 focused tests for NoteViewModal component
 */

import { fireEvent, render, screen } from '@testing-library/react-native';
import type React from 'react';
import { NoteViewModal } from '@/components/bible/NoteViewModal';
import { ThemeProvider } from '@/contexts/ThemeContext';
import type { Note } from '@/types/notes';

// The sheet reads the safe-area bottom inset for its bottom gap
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

const renderWithTheme = (component: React.ReactElement) => {
  return render(<ThemeProvider>{component}</ThemeProvider>);
};

describe('NoteViewModal', () => {
  const mockNote: Note = {
    note_id: 'note-123',
    content: 'This is a test note with detailed content that should be fully displayed.',
    created_at: '2025-01-01T12:00:00Z',
    updated_at: '2025-01-01T12:00:00Z',
    chapter_number: 1,
    book_id: 1,
    book_name: 'Genesis',
    verse_number: null,
  };

  const mockOnClose = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('should display full note content without truncation', () => {
    renderWithTheme(
      <NoteViewModal
        visible={true}
        note={mockNote}
        bookName="Genesis"
        chapterNumber={1}
        onClose={mockOnClose}
      />
    );

    expect(screen.getByText(mockNote.content)).toBeTruthy();
  });

  it('should display chapter reference in header', () => {
    renderWithTheme(
      <NoteViewModal
        visible={true}
        note={mockNote}
        bookName="Genesis"
        chapterNumber={1}
        onClose={mockOnClose}
      />
    );

    expect(screen.getByText('Genesis 1')).toBeTruthy();
  });

  it('should call onClose when close button is pressed', () => {
    renderWithTheme(
      <NoteViewModal
        visible={true}
        note={mockNote}
        bookName="Genesis"
        chapterNumber={1}
        onClose={mockOnClose}
      />
    );

    const closeButton = screen.getByTestId('view-close-button');
    fireEvent.press(closeButton);

    jest.runAllTimers();

    expect(mockOnClose).toHaveBeenCalled();
  });
});
