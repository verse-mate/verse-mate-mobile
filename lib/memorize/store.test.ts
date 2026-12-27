import AsyncStorage from '@react-native-async-storage/async-storage';
import { newItem, type VerseRef } from './progress';
import {
  changeItems,
  currentId,
  forgetMemorizeList,
  memorizeLoaded,
  memorizeSaved,
  noteRenames,
  readItems,
  readPending,
  resetMemorizeStoreForTests,
  setMemorizeOwner,
} from './store';

const psalm: VerseRef = {
  version: 'KJV',
  bookId: 19,
  book: 'Psalms',
  chapter: 119,
  verseStart: 11,
  verseEnd: 11,
};
const john: VerseRef = { ...psalm, bookId: 43, book: 'John', chapter: 3, verseStart: 16, verseEnd: 16 };
const verse = (ref = psalm) => newItem(ref, 'Thy word have I hid in mine heart');

beforeEach(async () => {
  resetMemorizeStoreForTests();
  await AsyncStorage.clear();
});

describe('the list on the phone', () => {
  it('is separate for each account and survives damaged data', async () => {
    await setMemorizeOwner('a');
    changeItems(() => [verse()]);
    await memorizeSaved();
    await setMemorizeOwner('b');
    expect(readItems()).toEqual([]);
    await setMemorizeOwner('a');
    expect(readItems()).toHaveLength(1);

    await AsyncStorage.setItem('MEMORIZE_V1:c', '{oops');
    await setMemorizeOwner('c');
    expect(readItems()).toEqual([]);
    await AsyncStorage.setItem('MEMORIZE_V1:d', '[null,{"id":1}]');
    await setMemorizeOwner('d');
    expect(readItems()).toEqual([]);
  });

  it('loads the signed-out list when the app starts signed out', async () => {
    await AsyncStorage.setItem('MEMORIZE_V1:guest', JSON.stringify([verse()]));
    expect(memorizeLoaded()).toBe(false);
    await setMemorizeOwner(null);
    expect(memorizeLoaded()).toBe(true);
    expect(readItems()).toHaveLength(1);
  });

  it('applies a change made while the list is read to the list, not to an empty one', async () => {
    await AsyncStorage.setItem('MEMORIZE_V1:a', JSON.stringify([verse()]));
    const reading = setMemorizeOwner('a');
    changeItems((list) => [verse(john), ...list]);
    expect(readItems()).toEqual([]);
    await reading;
    await Promise.resolve();
    expect(readItems().map((i) => i.book)).toEqual(['John', 'Psalms']);
    await memorizeSaved();
    expect(JSON.parse((await AsyncStorage.getItem('MEMORIZE_V1:a')) ?? '[]')).toHaveLength(2);
  });

  it('gives the signed-out list to the first account that signs in', async () => {
    await setMemorizeOwner(null);
    changeItems(() => [verse(), verse(john)]);
    await memorizeSaved();
    await AsyncStorage.setItem('MEMORIZE_V1:a', JSON.stringify([verse()]));
    await setMemorizeOwner('a');
    // The psalm was on both lists: it is there once
    expect(readItems().map((i) => i.book).sort()).toEqual(['John', 'Psalms']);
    expect(readPending().changed).toHaveLength(1);
    expect(await AsyncStorage.getItem('MEMORIZE_V1:guest')).toBeNull();
  });
});

describe('what is marked for the account', () => {
  it('marks what the server keeps, for an account only', async () => {
    await setMemorizeOwner(null);
    changeItems(() => [verse()]);
    expect(readPending().changed).toEqual([]);

    await setMemorizeOwner('a');
    const item = readItems()[0];
    changeItems(() => []);
    changeItems(() => [verse(john)]);
    const added = readItems()[0];
    expect(readPending().changed).toEqual([added.id]);
    expect(readPending().removed.map((r) => r.id)).toEqual([item.id]);
  });

  it('does not mark a change the server does not keep (text, a step left partway)', async () => {
    await setMemorizeOwner('a');
    const item = verse();
    changeItems(() => [item]);
    await memorizeSaved();
    // As if the server had taken it
    const { writePending } = await import('./store');
    writePending({ changed: [], removed: [], refused: [] });
    changeItems((list) =>
      list.map((i) => ({ ...i, text: 'other', drafts: { blanks: { seed: 1, done: [0], missed: [] } } }))
    );
    expect(readPending().changed).toEqual([]);
    changeItems((list) => list.map((i) => ({ ...i, step: 1 })));
    expect(readPending().changed).toEqual([item.id]);
  });

  it('forgets a deleted account’s list', async () => {
    await setMemorizeOwner('a');
    changeItems(() => [verse()]);
    await memorizeSaved();
    await forgetMemorizeList('a');
    expect(readItems()).toEqual([]);
    expect(await AsyncStorage.getItem('MEMORIZE_V1:a')).toBeNull();
    expect(await AsyncStorage.getItem('MEMORIZE_PENDING_V1:a')).toBeNull();
  });
});

describe('a verse the server merged', () => {
  it('is found under its new id, however many merges', async () => {
    await setMemorizeOwner('a');
    noteRenames([
      { from: 'x', to: 'y' },
      { from: 'y', to: 'z' },
    ]);
    expect(currentId('x')).toBe('z');
    expect(currentId('q')).toBe('q');
    await setMemorizeOwner('b');
    expect(currentId('x')).toBe('x');
  });
});
