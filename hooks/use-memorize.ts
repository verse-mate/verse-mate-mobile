/**
 * Memorize: the list of verses on this phone (./lib/memorize/store.ts, kept in step with the
 * account by ./lib/memorize/sync.ts) and what can be done with it. The same actions as the web's
 * useMemorize.
 */
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getBookById } from '@/constants/bible-books';
import { useOfflineContext } from '@/contexts/OfflineContext';
import { useToast } from '@/contexts/ToastContext';
import { useMemorizeEnabled } from '@/hooks/features/use-feature';
import { useBibleVersion } from '@/hooks/use-bible-version';
import { AnalyticsEvent, analytics } from '@/lib/analytics';
import {
  type Draft,
  findSaved,
  isDue,
  isMemorized,
  MAX_VERSES,
  METHODS,
  type MemorizeItem,
  type Method,
  moveOn,
  newItem,
  recordTry,
  resize,
  type VerseRef,
  withoutTakenIn,
} from '@/lib/memorize/progress';
import { changeItems, readItems, useMemorizeItems } from '@/lib/memorize/store';
import { withoutVerseMarkers } from '@/lib/memorize/words';
import { bibleChapterQuery, chapterFromQueryData } from '@/src/api/hooks';

export type AddedFrom = 'reader' | 'verse_of_the_day' | 'top_100' | 'bible_search';

/**
 * The text of verses `verseStart` to `verseEnd` in their Bible version: from the phone when that
 * book is downloaded, else the API. Null when the chapter lacks any of them or can't be loaded.
 */
export function usePassageText() {
  const queryClient = useQueryClient();
  const { downloadedBibleBooks } = useOfflineContext();
  const books = useRef(downloadedBibleBooks);
  books.current = downloadedBibleBooks;

  return useCallback(
    async (ref: VerseRef): Promise<string | null> => {
      const isLocal = (books.current?.[ref.version] ?? []).includes(ref.bookId);
      try {
        const data = await queryClient.fetchQuery({
          ...bibleChapterQuery(ref.bookId, ref.chapter, ref.version, isLocal),
          staleTime: Number.POSITIVE_INFINITY,
          networkMode: 'always',
        });
        const chapter = chapterFromQueryData(data);
        const verses = (chapter?.sections ?? [])
          .flatMap((section) => section.verses)
          .filter((v) => v.number >= ref.verseStart && v.number <= ref.verseEnd && v.text.trim());
        if (verses.length !== ref.verseEnd - ref.verseStart + 1) return null;
        return verses.map((v) => withoutVerseMarkers(v.text)).join(' ');
      } catch {
        return null;
      }
    },
    [queryClient]
  );
}

export function useMemorize({ fetchMissingText = true } = {}) {
  const items = useMemorizeItems();
  const loadText = usePassageText();

  // A verse added on another device arrives without its text: fetch it in its own version.
  const missing = fetchMissingText
    ? items
        .filter((item) => !item.text)
        .map((item) => item.id)
        .join(',')
    : '';
  useEffect(() => {
    if (!missing) return;
    let cancelled = false;
    (async () => {
      for (const item of readItems().filter((i) => !i.text)) {
        const text = await loadText(item);
        if (cancelled) return;
        if (text)
          changeItems((list) =>
            list.map((i) => (i.id === item.id && !i.text ? { ...i, text } : i))
          );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [missing, loadText]);

  const actions = useMemo(() => {
    const change = (id: string, fn: (item: MemorizeItem) => MemorizeItem) =>
      changeItems((list) => list.map((item) => (item.id === id ? fn(item) : item)));
    /** Adds a verse, or returns the one already on the list. */
    const add = (ref: VerseRef, text: string, from: AddedFrom): MemorizeItem => {
      const existing = findSaved(readItems(), ref);
      if (existing) return existing;
      const item = newItem(ref, text);
      // Entries nobody has practiced that the new passage takes in go
      changeItems((list) => withoutTakenIn([item, ...list], item));
      analytics.track(AnalyticsEvent.MEMORIZE_VERSE_ADDED, { from, version: ref.version });
      return item;
    };

    return {
      add,
      /**
       * The passage's entry on the list, put there first when it is not (a passage longer than
       * one entry holds is cut to its start). Null when its text can't be loaded.
       */
      async addPassage(ref: VerseRef, from: AddedFrom): Promise<MemorizeItem | null> {
        const passage = {
          ...ref,
          verseEnd: Math.min(ref.verseEnd, ref.verseStart + MAX_VERSES - 1),
        };
        const listed = findSaved(readItems(), passage);
        if (listed) return listed;
        const text = await loadText(passage);
        return text ? add(passage, text, from) : null;
      },
      /** Adds verses to a card or takes them off. Returns the id of the card that now holds them. */
      resize(id: string, verseStart: number, verseEnd: number, text: string): string {
        let shown = id;
        changeItems((list) => {
          const result = resize(list, id, verseStart, verseEnd, text);
          shown = result.id;
          return result.items;
        });
        return shown;
      },
      remove(id: string) {
        changeItems((list) => list.filter((item) => item.id !== id));
      },
      saveDraft(id: string, method: Method, draft: Draft | undefined) {
        change(id, (item) => ({
          ...item,
          drafts: { ...item.drafts, [method]: draft },
          updatedAt: new Date().toISOString(),
        }));
      },
      moveOn(id: string, method: Method) {
        change(id, (item) => moveOn(item, method));
      },
      stepStarted(method: Method) {
        analytics.track(AnalyticsEvent.MEMORIZE_STEP_STARTED, {
          step: METHODS.indexOf(method) + 1,
          method,
        });
      },
      record(id: string, method: Method, passed: boolean, score: number) {
        const before = readItems().find((item) => item.id === id);
        if (!before) return;
        change(id, (item) => recordTry(item, method, passed));
        analytics.track(AnalyticsEvent.MEMORIZE_STEP_FINISHED, {
          step: METHODS.indexOf(method) + 1,
          method,
          passed,
          score: Math.round(score * 100),
        });
        if (method !== 'write') return;
        if (!isMemorized(before) && passed)
          analytics.track(AnalyticsEvent.MEMORIZE_VERSE_MEMORIZED, {});
        if (isMemorized(before) && isDue(before))
          analytics.track(AnalyticsEvent.MEMORIZE_REFRESH_FINISHED, {
            recalled: passed,
            stage: before.refreshStage,
          });
      },
    };
  }, [loadText]);

  return { items, loadText, ...actions };
}

export type Memorize = ReturnType<typeof useMemorize>;

/**
 * The Memorize action on a verse in the reader. It puts the verse (or a passage of up to three)
 * on the list; once it is there, the same button opens it for practice.
 */
export function useMemorizeVerse({
  bookId,
  book,
  chapter,
  verseStart,
  verseEnd,
  version,
  onOpen,
}: Omit<VerseRef, 'version'> & {
  version: string;
  /** Called as the verse's Memorize page opens, so the sheet can close */
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const enabled = useMemorizeEnabled();
  const { items, add, loadText } = useMemorize({ fetchMissingText: false });
  // A longer highlight is more than a passage to learn: its first verse is memorized
  const end = verseEnd - verseStart + 1 > MAX_VERSES ? verseStart : verseEnd;
  const ref: VerseRef = { version, bookId, book, chapter, verseStart, verseEnd: end };
  const listed = findSaved(items, ref);
  const memorized = !!listed && isMemorized(listed);
  const [busy, setBusy] = useState(false);

  const onPress = async () => {
    if (listed) {
      onOpen();
      router.push(`/memorize/${listed.id}`);
      return;
    }
    if (busy) return;
    setBusy(true);
    const text = await loadText(ref);
    setBusy(false);
    if (!text) {
      showToast(t('memorize.add.load_failed'), { kind: 'error' });
      return;
    }
    add(ref, text, 'reader');
    showToast(t('memorize.action.added'));
  };

  return {
    /** False when the memorize flag is off: the action is not shown */
    enabled: enabled && verseStart > 0,
    listed: !!listed,
    memorized,
    busy,
    label: memorized
      ? t('memorize.action.learned')
      : listed
        ? t('memorize.action.practice')
        : t('memorize.action.memorize'),
    onPress,
  };
}

export type MemorizeVerseAction = ReturnType<typeof useMemorizeVerse>;

/**
 * The Memorize action for a verse sheet: the tapped verse, or the highlight it belongs to, in
 * the reader's Bible version.
 */
export function useVerseSheetMemorize({
  bookId,
  chapter,
  verseNumber,
  highlightGroup,
  onOpen,
}: {
  bookId: number;
  chapter: number;
  verseNumber: number | null;
  highlightGroup: { startVerse: number; endVerse: number } | null;
  onOpen: () => void;
}): MemorizeVerseAction {
  const { bibleVersion } = useBibleVersion();
  const verseStart = highlightGroup?.startVerse ?? verseNumber ?? 0;
  return useMemorizeVerse({
    bookId,
    book: getBookById(bookId)?.name ?? '',
    chapter,
    verseStart,
    verseEnd: highlightGroup?.endVerse ?? verseStart,
    version: bibleVersion,
    onOpen,
  });
}
