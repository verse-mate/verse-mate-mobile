import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { BibleVersionBookList } from '@/components/offline/BibleVersionBookList';

const mockDeleteBibleBook = jest.fn();

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

jest.mock('@/contexts/OfflineContext', () => ({
  useOfflineContext: () => ({
    downloadBibleBook: jest.fn(),
    deleteBibleBook: mockDeleteBibleBook,
    downloadedBibleBooks: { NASB1995: [1] },
  }),
}));

jest.mock('@/contexts/ThemeContext', () => ({
  useTheme: () => ({
    mode: 'light',
    colors: new Proxy({}, { get: () => '#000000' }),
  }),
}));

jest.mock('@/contexts/ToastContext', () => ({
  useToast: () => ({ showToast: jest.fn() }),
}));

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(),
  ImpactFeedbackStyle: { Light: 'light' },
}));

describe('BibleVersionBookList deleting one book', () => {
  beforeEach(() => {
    mockDeleteBibleBook.mockReset();
    mockDeleteBibleBook.mockResolvedValue(undefined);
  });

  it('asks for confirmation before deleting, and Cancel keeps the book', () => {
    render(<BibleVersionBookList versionKey="NASB1995" />);

    fireEvent.press(screen.getByTestId('book-delete-1'));

    expect(mockDeleteBibleBook).not.toHaveBeenCalled();
    expect(screen.getByRole('header', { name: 'Delete Download' })).toBeTruthy();
    expect(screen.getByText(/delete Genesis\?/)).toBeTruthy();

    fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));

    expect(mockDeleteBibleBook).not.toHaveBeenCalled();
    expect(screen.queryByRole('header', { name: 'Delete Download' })).toBeNull();
  });

  it('deletes the book once the deletion is confirmed', async () => {
    render(<BibleVersionBookList versionKey="NASB1995" />);

    fireEvent.press(screen.getByTestId('book-delete-1'));
    fireEvent.press(screen.getByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(mockDeleteBibleBook).toHaveBeenCalledWith('NASB1995', 1));
    expect(mockDeleteBibleBook).toHaveBeenCalledTimes(1);
  });
});
