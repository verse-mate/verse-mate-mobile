import AsyncStorage from '@react-native-async-storage/async-storage';
import { authenticatedFetch } from '@/lib/api/authenticated-fetch';
import { newItem, type VerseRef } from './progress';
import {
  changeItems,
  currentId,
  readItems,
  readPending,
  resetMemorizeStoreForTests,
  setMemorizeOwner,
} from './store';
import { fromWire, syncMemorize, toWire, type WireVerse } from './sync';

jest.mock('@/lib/api/authenticated-fetch', () => ({ authenticatedFetch: jest.fn() }));
const fetchMock = authenticatedFetch as jest.MockedFunction<typeof authenticatedFetch>;

const psalm: VerseRef = {
  version: 'KJV',
  bookId: 19,
  book: 'Psalms',
  chapter: 119,
  verseStart: 11,
  verseEnd: 11,
};
const john: VerseRef = { ...psalm, bookId: 43, book: 'John', chapter: 3, verseStart: 16, verseEnd: 16 };

const reply = (status: number, body: unknown) =>
  ({ ok: status < 400, status, json: async () => body }) as Response;
const sentBody = (call = 0) =>
  JSON.parse(String((fetchMock.mock.calls[call][1] as RequestInit).body)) as {
    device_time: string;
    verses: WireVerse[];
  };

beforeEach(async () => {
  resetMemorizeStoreForTests();
  await AsyncStorage.clear();
  fetchMock.mockReset();
});

it('never asks the server for a signed-out reader', async () => {
  await setMemorizeOwner(null);
  changeItems(() => [newItem(psalm, 'text')]);
  await syncMemorize();
  expect(fetchMock).not.toHaveBeenCalled();
});

it('sends what changed and takes the server’s list, keeping the text it does not store', async () => {
  await setMemorizeOwner('a');
  const item = newItem(psalm, 'Thy word');
  changeItems(() => [item]);
  const fromWeb = toWire(newItem(john, ''));
  fetchMock.mockResolvedValueOnce(
    reply(200, { verses: [fromWeb, toWire(item)], renamed: [], rejected: [] })
  );

  await syncMemorize();

  expect(String(fetchMock.mock.calls[0][0])).toMatch(/\/memorize\/sync$/);
  expect(sentBody().verses.map((v) => v.id)).toEqual([item.id]);
  expect(readItems().map((i) => [i.book, i.text])).toEqual([
    ['John', ''],
    ['Psalms', 'Thy word'],
  ]);
  expect(readPending()).toEqual({ changed: [], removed: [], refused: [] });
});

it('only reads the list when nothing changed here', async () => {
  await setMemorizeOwner('a');
  fetchMock.mockResolvedValueOnce(reply(200, { verses: [toWire(newItem(john, ''))] }));
  await syncMemorize();
  expect(String(fetchMock.mock.calls[0][0])).toMatch(/\/memorize$/);
  expect(readItems()).toHaveLength(1);
});

it('keeps a change made while the request was out, and sends it next time', async () => {
  await setMemorizeOwner('a');
  const item = newItem(psalm, 'Thy word');
  changeItems(() => [item]);
  fetchMock.mockImplementationOnce(async () => {
    changeItems((list) => list.map((i) => ({ ...i, step: 1 })));
    return reply(200, { verses: [toWire(item)], renamed: [], rejected: [] });
  });
  fetchMock.mockResolvedValueOnce(
    reply(200, { verses: [toWire({ ...item, step: 1 })], renamed: [], rejected: [] })
  );

  jest.useFakeTimers();
  try {
    await syncMemorize();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(readItems()[0].step).toBe(1);
    // The next exchange follows a moment later, with the change
    await jest.advanceTimersByTimeAsync(2000);
  } finally {
    jest.useRealTimers();
  }

  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(sentBody(1).verses[0].step).toBe(1);
  expect(readItems()[0].step).toBe(1);
  expect(readPending().changed).toEqual([]);
});

it('follows the server when it merged the verse into one added on another device', async () => {
  await setMemorizeOwner('a');
  const item = newItem(psalm, 'Thy word');
  changeItems(() => [item]);
  const there = { ...toWire(item), id: 'from-the-web' };
  fetchMock.mockResolvedValueOnce(
    reply(200, { verses: [there], renamed: [{ from: item.id, to: 'from-the-web' }], rejected: [] })
  );

  await syncMemorize();

  expect(readItems().map((i) => [i.id, i.text])).toEqual([['from-the-web', 'Thy word']]);
  expect(currentId(item.id)).toBe('from-the-web');
});

it('sends a removed verse as removed', async () => {
  await setMemorizeOwner('a');
  const item = newItem(psalm, 'Thy word');
  fetchMock.mockResolvedValueOnce(reply(200, { verses: [toWire(item)], renamed: [], rejected: [] }));
  changeItems(() => [item]);
  await syncMemorize();

  changeItems(() => []);
  fetchMock.mockResolvedValueOnce(
    reply(200, {
      verses: [{ ...toWire(item), deleted_at: new Date().toISOString() }],
      renamed: [],
      rejected: [],
    })
  );
  await syncMemorize();

  const sent = sentBody(1).verses;
  expect(sent).toHaveLength(1);
  expect(sent[0].deleted_at).not.toBeNull();
  expect(readItems()).toEqual([]);
  expect(readPending().removed).toEqual([]);
});

it('keeps the changes marked when the server can not be reached', async () => {
  await setMemorizeOwner('a');
  const item = newItem(psalm, 'Thy word');
  changeItems(() => [item]);
  fetchMock.mockRejectedValueOnce(new Error('offline'));
  await syncMemorize();
  expect(readPending().changed).toEqual([item.id]);
  expect(readItems()).toHaveLength(1);
});

it('keeps a verse the server refused on the phone, without sending it again and again', async () => {
  await setMemorizeOwner('a');
  const item = newItem(psalm, 'Thy word');
  changeItems(() => [item]);
  fetchMock.mockResolvedValueOnce(
    reply(200, { verses: [], renamed: [], rejected: [{ id: item.id, reason: 'limit' }] })
  );
  await syncMemorize();
  expect(readItems().map((i) => i.id)).toEqual([item.id]);
  expect(readPending()).toEqual({ changed: [], removed: [], refused: [item.id] });
});

describe('the verses a card began with', () => {
  it('go to the server and back, and stay when a server from before sends none', () => {
    const grown = { ...newItem({ ...psalm, verseStart: 10 }, 'text'), main: [11, 11] as [number, number] };
    expect(toWire(grown)).toMatchObject({ verse_start: 10, verse_end: 11, main_start: 11, main_end: 11 });
    expect(fromWire(toWire(grown)).main).toEqual([11, 11]);
    const { main_start: _s, main_end: _e, ...older } = toWire(grown);
    expect(fromWire(older, grown).main).toEqual([11, 11]);
  });
});
