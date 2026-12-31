import { parseVerseReference } from '@/utils/topics/parseVerseReference';

describe('parseVerseReference', () => {
  it.each([
    ['Song of Songs 2:1', 22],
    ['Song of Solomon 2:1', 22],
    ['Psalm 23:1', 19],
  ])('finds the book of %s', (reference, bookId) => {
    expect(parseVerseReference(reference)?.bookId).toBe(bookId);
  });
});
