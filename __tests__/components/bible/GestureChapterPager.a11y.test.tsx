import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { GestureChapterPager } from '@/components/bible/GestureChapterPager';
import { mockTestamentBooks } from '../../mocks/data/bible-books.data';

type Nav = { seq: number; bookId: number; chapterNumber: number } | null;

const renderPage = (bookId: number, chapterNumber: number) => (
  <Text testID={`page-${bookId}-${chapterNumber}`}>{`${bookId}:${chapterNumber}`}</Text>
);

function pager(externalNav: Nav, route: { bookId: number; chapterNumber: number }) {
  return (
    <GestureChapterPager
      bookId={route.bookId}
      chapterNumber={route.chapterNumber}
      seedBookId={40}
      seedChapterNumber={2}
      bookName=""
      booksMetadata={mockTestamentBooks}
      externalNav={externalNav}
      onChapterChange={jest.fn()}
      renderChapterPage={renderPage}
    />
  );
}

describe('GestureChapterPager accessibility', () => {
  it('exposes only the chapter on screen, keeping its neighbours mounted but hidden', () => {
    render(pager(null, { bookId: 40, chapterNumber: 2 }));

    expect(screen.getByTestId('page-40-2')).toBeTruthy();
    expect(screen.queryByTestId('page-40-1')).toBeNull();
    expect(screen.queryByTestId('page-40-3')).toBeNull();
    expect(screen.getByTestId('page-40-1', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByTestId('page-40-3', { includeHiddenElements: true })).toBeTruthy();
  });

  it('moves the exposed page with a jump', () => {
    const { rerender } = render(pager(null, { bookId: 40, chapterNumber: 2 }));
    rerender(pager({ seq: 1, bookId: 30, chapterNumber: 2 }, { bookId: 30, chapterNumber: 2 }));

    expect(screen.getByTestId('page-30-2')).toBeTruthy();
    expect(screen.queryByTestId('page-30-1')).toBeNull();
    expect(screen.queryByTestId('page-30-3')).toBeNull();
  });
});
