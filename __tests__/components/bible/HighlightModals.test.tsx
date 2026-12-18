/**
 * Tests for Highlight Modal Components
 *
 * This test suite covers HighlightSelectionSheet and HighlightEditMenu components
 * with focused tests on critical functionality.
 *
 * @see Task Group 3.1: Write 2-8 focused tests for modals
 */

import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { HighlightEditMenu } from '@/components/bible/HighlightEditMenu';
import { HighlightSelectionSheet } from '@/components/bible/HighlightSelectionSheet';
import { ThemeProvider } from '@/contexts/ThemeContext';

// Mock haptics
jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn().mockResolvedValue(undefined),
  ImpactFeedbackStyle: {
    Light: 'light',
  },
}));

const renderWithTheme = (component: React.ReactElement) => {
  return render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider>{component}</ThemeProvider>
    </SafeAreaProvider>
  );
};

describe('HighlightSelectionSheet', () => {
  const mockOnColorSelect = jest.fn();
  const mockOnClose = jest.fn();

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('renders with verse range for single verse', () => {
    renderWithTheme(
      <HighlightSelectionSheet
        visible={true}
        verseRange={{ start: 2, end: 2 }}
        onColorSelect={mockOnColorSelect}
        onClose={mockOnClose}
      />
    );

    expect(screen.getByText('Verse 2')).toBeTruthy();
    expect(screen.getByText('Highlight verse')).toBeTruthy();
  });

  it('renders with verse range for multiple verses', () => {
    renderWithTheme(
      <HighlightSelectionSheet
        visible={true}
        verseRange={{ start: 1, end: 5 }}
        onColorSelect={mockOnColorSelect}
        onClose={mockOnClose}
      />
    );

    expect(screen.getByText('Verses 1-5')).toBeTruthy();
  });

  it('displays color picker component', () => {
    renderWithTheme(
      <HighlightSelectionSheet
        visible={true}
        verseRange={{ start: 1, end: 1 }}
        onColorSelect={mockOnColorSelect}
        onClose={mockOnClose}
      />
    );

    // Color picker should render all colors
    expect(screen.getByTestId('color-button-yellow')).toBeTruthy();
    expect(screen.getByTestId('color-button-green')).toBeTruthy();
    expect(screen.getByTestId('color-button-blue')).toBeTruthy();
    expect(screen.getByTestId('color-button-pink')).toBeTruthy();
    expect(screen.getByTestId('color-button-purple')).toBeTruthy();
    expect(screen.getByTestId('color-button-orange')).toBeTruthy();
    expect(screen.getByTestId('color-button-red')).toBeTruthy();
    expect(screen.getByTestId('color-button-teal')).toBeTruthy();
    expect(screen.getByTestId('color-button-brown')).toBeTruthy();
  });

  it('triggers onColorSelect callback when color is selected', async () => {
    renderWithTheme(
      <HighlightSelectionSheet
        visible={true}
        verseRange={{ start: 1, end: 1 }}
        onColorSelect={mockOnColorSelect}
        onClose={mockOnClose}
      />
    );

    fireEvent.press(screen.getByTestId('color-button-green'));

    await waitFor(() => {
      // A whole-verse range has nothing to choose: the colour is for its verses.
      expect(mockOnColorSelect).toHaveBeenCalledWith('green', 'verse');
    });
  });

  it('offers the selection actions it is given, closing before acting', async () => {
    const copy = jest.fn();
    const note = jest.fn();
    renderWithTheme(
      <HighlightSelectionSheet
        visible={true}
        verseRange={{ start: 1, end: 1, startChar: 4, endChar: 9 }}
        text="light"
        actions={{ copy, note }}
        onColorSelect={mockOnColorSelect}
        onClose={mockOnClose}
      />
    );

    expect(screen.queryByTestId('highlight-action-share')).toBeNull();
    fireEvent.press(screen.getByTestId('highlight-action-note'));
    await waitFor(() => {
      expect(mockOnClose).toHaveBeenCalled();
      expect(note).toHaveBeenCalledTimes(1);
    });
    expect(copy).not.toHaveBeenCalled();
  });

  it('applies the colour to the chosen scope for selected words', async () => {
    renderWithTheme(
      <HighlightSelectionSheet
        visible={true}
        verseRange={{ start: 1, end: 1, startChar: 4, endChar: 9 }}
        text="light"
        bookName="John"
        canHighlightAll
        onColorSelect={mockOnColorSelect}
        onClose={mockOnClose}
      />
    );

    expect(screen.getByText('All in John')).toBeTruthy();
    fireEvent.press(screen.getByTestId('color-button-green'));
    await waitFor(() => {
      expect(mockOnColorSelect).toHaveBeenLastCalledWith('green', 'selection');
    });

    fireEvent.press(screen.getByTestId('highlight-scope-book'));
    expect(screen.getByTestId('highlight-scope-hint')).toBeTruthy();
    fireEvent.press(screen.getByTestId('color-button-blue'));
    await waitFor(() => {
      expect(mockOnColorSelect).toHaveBeenLastCalledWith('blue', 'book');
    });
  });

  it('with All in John picked, the remove row removes the words across the book', async () => {
    const remove = jest.fn();
    const removeAllInBook = jest.fn();
    renderWithTheme(
      <HighlightSelectionSheet
        visible={true}
        verseRange={{ start: 1, end: 1, startChar: 4, endChar: 9 }}
        text="light"
        bookName="John"
        canHighlightAll
        actions={{ remove }}
        onRemoveAllInBook={removeAllInBook}
        onColorSelect={mockOnColorSelect}
        onClose={mockOnClose}
      />
    );

    // On the selection it is the usual remove.
    expect(screen.getByText('Remove Highlight')).toBeTruthy();

    fireEvent.press(screen.getByTestId('highlight-scope-book'));
    expect(screen.getByText('Remove All in John')).toBeTruthy();
    fireEvent.press(screen.getByTestId('highlight-action-remove'));
    await waitFor(() => {
      expect(mockOnClose).toHaveBeenCalled();
      expect(removeAllInBook).toHaveBeenCalledTimes(1);
    });
    expect(remove).not.toHaveBeenCalled();
  });

  it('offers Remove All in John even when the selection itself is not highlighted', () => {
    renderWithTheme(
      <HighlightSelectionSheet
        visible={true}
        verseRange={{ start: 1, end: 1, startChar: 4, endChar: 9 }}
        text="light"
        bookName="John"
        canHighlightAll
        onRemoveAllInBook={jest.fn()}
        onColorSelect={mockOnColorSelect}
        onClose={mockOnClose}
      />
    );

    expect(screen.queryByTestId('highlight-action-remove')).toBeNull();
    fireEvent.press(screen.getByTestId('highlight-scope-book'));
    expect(screen.getByText('Remove All in John')).toBeTruthy();
  });

  it('closes modal when backdrop is pressed', async () => {
    renderWithTheme(
      <HighlightSelectionSheet
        visible={true}
        verseRange={{ start: 1, end: 1 }}
        onColorSelect={mockOnColorSelect}
        onClose={mockOnClose}
      />
    );

    fireEvent.press(screen.getByTestId('backdrop'));

    await waitFor(() => {
      expect(mockOnClose).toHaveBeenCalled();
    });
  });
});

describe('HighlightEditMenu', () => {
  const mockOnColorChange = jest.fn();
  const mockOnDelete = jest.fn();
  const mockOnClose = jest.fn();

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('renders with current color selected', () => {
    renderWithTheme(
      <HighlightEditMenu
        visible={true}
        currentColor="green"
        onColorChange={mockOnColorChange}
        onDelete={mockOnDelete}
        onClose={mockOnClose}
      />
    );

    expect(screen.getByText('Change Color')).toBeTruthy();
    // Current color should show checkmark
    expect(screen.getByTestId('checkmark-green')).toBeTruthy();
  });

  it('triggers onColorChange callback when color is selected', async () => {
    renderWithTheme(
      <HighlightEditMenu
        visible={true}
        currentColor="yellow"
        onColorChange={mockOnColorChange}
        onDelete={mockOnDelete}
        onClose={mockOnClose}
      />
    );

    fireEvent.press(screen.getByTestId('color-button-blue'));

    await waitFor(() => {
      expect(mockOnColorChange).toHaveBeenCalledWith('blue');
    });
  });

  it('triggers onDelete callback when delete button is pressed', async () => {
    renderWithTheme(
      <HighlightEditMenu
        visible={true}
        currentColor="yellow"
        onColorChange={mockOnColorChange}
        onDelete={mockOnDelete}
        onClose={mockOnClose}
      />
    );

    fireEvent.press(screen.getByText('Delete Highlight'));

    await waitFor(() => {
      expect(mockOnDelete).toHaveBeenCalled();
    });
  });

  it('closes modal when backdrop is pressed', async () => {
    renderWithTheme(
      <HighlightEditMenu
        visible={true}
        currentColor="yellow"
        onColorChange={mockOnColorChange}
        onDelete={mockOnDelete}
        onClose={mockOnClose}
      />
    );

    fireEvent.press(screen.getByTestId('backdrop'));

    await waitFor(() => {
      expect(mockOnClose).toHaveBeenCalled();
    });
  });
});
