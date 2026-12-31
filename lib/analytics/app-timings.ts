import * as Updates from 'expo-updates';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import type { Client } from '@/src/api/generated/client';
import { analytics } from './analytics';
import { AnalyticsEvent, type AppTiming } from './types';

const PER_APP_START = 50;
const LATEST_COLD_START_MS = 5_000;
const TIMED_METHODS = ['get', 'post', 'put', 'patch', 'delete'] as const;
const RELEASE =
  Updates.isEmbeddedLaunch || !Updates.updateId ? 'embedded' : Updates.updateId;

type Source = 'device' | 'network';
type ChapterText = { chapter: string; source: Source; reader?: object };

const { nativePerformanceNow } = globalThis as { nativePerformanceNow?: () => number };
const now = nativePerformanceNow ?? Date.now;
const javaScriptStartedAt =
  typeof __BUNDLE_START_TIME__ === 'number' ? __BUNDLE_START_TIME__ : now();

let sent = 0;

function record(timing: AppTiming) {
  if (Platform.OS === 'web' || sent >= PER_APP_START || !analytics.isEnabled()) return;
  sent += 1;
  analytics.track(AnalyticsEvent.APP_TIMING, {
    ...timing,
    ms: Math.round(timing.ms),
    release: RELEASE,
  });
}

export const chapterKey = (bookId: number, chapterNumber: number) => `${bookId}:${chapterNumber}`;

const laidOut = new Set<ChapterText>();
let readers: object[] = [];
const openChapter = (bookId: number, chapterNumber: number) => ({
  chapter: chapterKey(bookId, chapterNumber),
  since: now(),
});

let awaited: ReturnType<typeof openChapter> | null = null;
let starting = true;
let launchScreenGone = false;
let leftAt = Number.NEGATIVE_INFINITY;

function settle() {
  if (!awaited || (starting && !launchScreenGone)) return;
  const { chapter, since } = awaited;
  const reader = readers.at(-1);
  const text = [...laidOut].find((each) => each.chapter === chapter && each.reader === reader);
  if (!text) return;
  record(
    starting
      ? { name: 'start', ms: now() - javaScriptStartedAt }
      : { name: 'chapter', ms: now() - since, source: text.source }
  );
  starting = false;
  awaited = null;
}

export function appRevealed() {
  launchScreenGone = true;
  settle();
}

export function stopAwaitingChapter() {
  starting = false;
  awaited = null;
}

AppState.addEventListener('change', (state) => {
  if (state === 'background') {
    leftAt = Number.POSITIVE_INFINITY;
    stopAwaitingChapter();
  }
  if (state === 'active') {
    if (leftAt === Number.POSITIVE_INFINITY) leftAt = now();
    if (now() - javaScriptStartedAt > LATEST_COLD_START_MS) starting = false;
  }
});

export function useChapterInView(
  bookId: number,
  chapterNumber: number,
  { textOnScreen, failed }: { textOnScreen: boolean; failed: boolean }
) {
  const opened = useMemo(() => openChapter(bookId, chapterNumber), [bookId, chapterNumber]);

  useLayoutEffect(() => {
    const reader = {};
    readers.push(reader);
    return () => {
      readers = readers.filter((each) => each !== reader);
    };
  }, []);

  useLayoutEffect(() => {
    awaited = opened;
    return () => {
      if (awaited === opened) awaited = null;
    };
  }, [opened]);

  useLayoutEffect(() => {
    if (!textOnScreen || failed) stopAwaitingChapter();
  });

  useEffect(settle, [bookId, chapterNumber]);
}

export function useChapterText(chapter: string | null, source: Source) {
  const shown = useRef<ChapterText | null>(null);

  useLayoutEffect(
    () => () => {
      if (shown.current) laidOut.delete(shown.current);
      shown.current = null;
    },
    [chapter]
  );

  return useCallback(() => {
    if (!chapter || shown.current) return;
    shown.current = { chapter, source, reader: readers.at(-1) };
    laidOut.add(shown.current);
    settle();
  }, [chapter, source]);
}

export const timeLimitReached = () =>
  Object.assign(new Error('The time limit was reached'), { name: 'TimeoutError' });

type Call = (options: {
  url: string;
  fetch?: typeof fetch;
  signal?: AbortSignal | null;
}) => Promise<unknown>;

export function timeAnswers(client: Client) {
  const methods = client as unknown as Record<(typeof TIMED_METHODS)[number], Call>;
  for (const method of TIMED_METHODS) {
    const call = methods[method];
    methods[method] = (options) => {
      const send = options.fetch ?? client.getConfig().fetch ?? globalThis.fetch;
      let sentAt: number | undefined;
      let status = 0;
      const finish = (finalStatus: number) => {
        if (sentAt === undefined || leftAt >= sentAt) return;
        record({
          name: 'api',
          route: options.url,
          method: method.toUpperCase(),
          status: finalStatus,
          ms: now() - sentAt,
        });
      };
      const pending = call({
        ...options,
        fetch: (async (request: Request) => {
          sentAt = now();
          const response = await send(request);
          status = response.status;
          return response;
        }) as typeof fetch,
      });
      pending.then(
        () => finish(status),
        () => {
          const { signal } = options;
          if (signal?.aborted && signal.reason?.name !== 'TimeoutError') return;
          finish(status >= 400 ? status : 0);
        }
      );
      return pending;
    };
  }
}
