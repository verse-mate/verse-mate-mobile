import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactTestInstance } from 'react-test-renderer';
import { NoteOptionsModal } from '@/components/bible/NoteOptionsModal';
import type { Note } from '@/types/notes';

jest.mock('@/contexts/ThemeContext', () => ({
  useTheme: () => ({
    mode: 'light',
    colors: new Proxy({}, { get: () => '#000000' }),
  }),
}));

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium' },
}));

jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn() }));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

const note = {
  note_id: 'note-1',
  content: 'A note',
  book_id: 38,
  book_name: 'Zechariah',
  chapter_number: 9,
} as unknown as Note;

function touchTargetAncestor(element: ReactTestInstance): ReactTestInstance | null {
  let node = element.parent;
  while (node) {
    if (
      typeof node.type === 'string' &&
      (typeof node.props.onClick === 'function' ||
        typeof node.props.onStartShouldSetResponder === 'function')
    ) {
      return node;
    }
    node = node.parent;
  }
  return null;
}

function groupingAncestor(element: ReactTestInstance): ReactTestInstance | null {
  let node = element.parent;
  while (node) {
    if (
      typeof node.type === 'string' &&
      (node.props.accessible === true ||
        node.props.accessibilityElementsHidden === true ||
        node.props.importantForAccessibility === 'no-hide-descendants')
    ) {
      return node;
    }
    node = node.parent;
  }
  return null;
}

function renderSheet(deleteNote: (noteId: string) => Promise<void>) {
  render(
    <NoteOptionsModal
      visible
      onClose={jest.fn()}
      note={note}
      deleteNote={deleteNote}
      onEdit={jest.fn()}
    />
  );
}

describe('note options dialogs read line by line with a screen reader', () => {
  it('keeps the delete confirmation title and message out of any clickable element, with the title as a heading', async () => {
    renderSheet(jest.fn().mockResolvedValue(undefined));

    await act(async () => {
      fireEvent.press(screen.getByText('Delete'));
    });

    const title = screen.getByRole('header', { name: 'Delete Note' });
    expect(touchTargetAncestor(title)).toBeNull();
    expect(
      touchTargetAncestor(screen.getByText('Are you sure you want to delete this note?'))
    ).toBeNull();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Delete' })).toBeTruthy();
  });

  it('keeps the error dialog title and message out of any clickable element', async () => {
    renderSheet(jest.fn().mockRejectedValue(new Error('offline')));
    jest.spyOn(console, 'error').mockImplementation(() => {});

    await act(async () => {
      fireEvent.press(screen.getByText('Delete'));
    });
    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: 'Delete' }));
    });

    const title = screen.getByRole('header', { name: 'Error' });
    const message = screen.getByText('Failed to delete note.');
    expect(touchTargetAncestor(title)).toBeNull();
    expect(touchTargetAncestor(message)).toBeNull();
    expect(groupingAncestor(title)).toBeNull();
    expect(groupingAncestor(message)).toBeNull();
    expect(screen.getByRole('button', { name: 'OK' })).toBeTruthy();
  });

  it("closes the delete confirmation on VoiceOver's escape gesture without deleting", async () => {
    const deleteNote = jest.fn().mockResolvedValue(undefined);
    renderSheet(deleteNote);

    await act(async () => {
      fireEvent.press(screen.getByText('Delete'));
    });
    await act(async () => {
      fireEvent(screen.getByTestId('note-options-dialog'), 'accessibilityEscape');
    });

    expect(screen.queryByRole('header', { name: 'Delete Note' })).toBeNull();
    expect(deleteNote).not.toHaveBeenCalled();
  });
});
