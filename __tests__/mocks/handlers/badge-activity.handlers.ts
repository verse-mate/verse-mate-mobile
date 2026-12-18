import { HttpResponse, http } from 'msw';

const API_BASE_URL = 'http://localhost:4000';

type Chapter = { book_id: number; chapter_number: number };
type Activity = { read: Set<string>; heard: Set<string>; words: Set<string> };

const accounts = new Map<string, Activity>();
let failing: { status: number; method?: 'GET' | 'POST' } | null = null;

const accountFor = (token: string) => {
  let activity = accounts.get(token);
  if (!activity) {
    activity = { read: new Set(), heard: new Set(), words: new Set() };
    accounts.set(token, activity);
  }
  return activity;
};

const strongs = (raw: string) => {
  const match = raw
    .trim()
    .toUpperCase()
    .match(/^([GH])(\d+)$/);
  if (!match) return null;
  const number = Number.parseInt(match[2], 10);
  if (number < 1 || number > 9999) return null;
  return `${match[1]}${String(number).padStart(4, '0')}`;
};

const isChapter = ({ book_id, chapter_number }: Chapter) =>
  book_id >= 1 && book_id <= 66 && chapter_number >= 1 && chapter_number <= 150;

const toChapters = (ids: Set<string>) =>
  [...ids].map((id) => {
    const [book_id, chapter_number] = id.split(':').map(Number);
    return { book_id, chapter_number };
  });

export function resetBadgeActivityServer() {
  accounts.clear();
  failing = null;
}

export function failBadgeActivityServer(status: number | null, method?: 'GET' | 'POST') {
  failing = status === null ? null : { status, method };
}

const failure = (method: 'GET' | 'POST') =>
  failing && (!failing.method || failing.method === method)
    ? HttpResponse.json({ message: 'failing' }, { status: failing.status })
    : null;

const isWhole = (value: unknown) => Number.isInteger(value);

const breaksLimits = (body: {
  chapters_read?: Chapter[];
  chapters_heard?: Chapter[];
  words_looked_up?: string[];
}) =>
  (body.chapters_read ?? []).length > 1189 ||
  (body.chapters_heard ?? []).length > 1189 ||
  (body.words_looked_up ?? []).length > 1000 ||
  [...(body.chapters_read ?? []), ...(body.chapters_heard ?? [])].some(
    (c) => !isWhole(c?.book_id) || !isWhole(c?.chapter_number)
  ) ||
  (body.words_looked_up ?? []).some((w) => typeof w !== 'string' || w.length > 64);

export function badgeActivityOnServer(token: string) {
  const activity = accountFor(`Bearer ${token}`);
  return {
    chapters_read: toChapters(activity.read),
    chapters_heard: toChapters(activity.heard),
    words_looked_up: [...activity.words],
  };
}

export function seedBadgeActivityServer(
  token: string,
  seed: { chapters_read?: Chapter[]; chapters_heard?: Chapter[]; words_looked_up?: string[] }
) {
  const activity = accountFor(`Bearer ${token}`);
  for (const c of seed.chapters_read ?? []) activity.read.add(`${c.book_id}:${c.chapter_number}`);
  for (const c of seed.chapters_heard ?? []) activity.heard.add(`${c.book_id}:${c.chapter_number}`);
  for (const w of seed.words_looked_up ?? []) {
    const word = strongs(w);
    if (word) activity.words.add(word);
  }
}

export const badgeActivityHandlers = [
  http.get(`${API_BASE_URL}/user/badge-activity`, ({ request }) => {
    const token = request.headers.get('Authorization');
    if (!token) return HttpResponse.json({ message: 'Authentication required' }, { status: 401 });
    const failed = failure('GET');
    if (failed) return failed;
    const activity = accountFor(token);
    return HttpResponse.json({
      chapters_read: toChapters(activity.read),
      chapters_heard: toChapters(activity.heard),
      words_looked_up: [...activity.words],
    });
  }),
  http.post(`${API_BASE_URL}/user/badge-activity`, async ({ request }) => {
    const token = request.headers.get('Authorization');
    if (!token) return HttpResponse.json({ message: 'Authentication required' }, { status: 401 });
    const failed = failure('POST');
    if (failed) return failed;
    const body = (await request.json()) as {
      chapters_read?: Chapter[];
      chapters_heard?: Chapter[];
      words_looked_up?: string[];
    };
    if (breaksLimits(body)) {
      return HttpResponse.json({ message: 'Validation failed' }, { status: 422 });
    }
    const activity = accountFor(token);
    const rejected = {
      chapters_read: [] as Chapter[],
      chapters_heard: [] as Chapter[],
      words_looked_up: [] as string[],
    };
    for (const chapter of body.chapters_read ?? []) {
      if (isChapter(chapter)) activity.read.add(`${chapter.book_id}:${chapter.chapter_number}`);
      else rejected.chapters_read.push(chapter);
    }
    for (const chapter of body.chapters_heard ?? []) {
      if (isChapter(chapter)) activity.heard.add(`${chapter.book_id}:${chapter.chapter_number}`);
      else rejected.chapters_heard.push(chapter);
    }
    for (const raw of body.words_looked_up ?? []) {
      const word = strongs(raw);
      if (word) activity.words.add(word);
      else rejected.words_looked_up.push(raw);
    }
    return HttpResponse.json({
      chapters_read: activity.read.size,
      chapters_heard: activity.heard.size,
      words_looked_up: activity.words.size,
      rejected,
    });
  }),
];
