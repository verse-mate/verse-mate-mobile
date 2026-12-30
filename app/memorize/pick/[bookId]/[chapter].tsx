/**
 * Pick from the Bible, once a chapter is chosen: its verses, to tap the one to memorize. The
 * verse goes on the list and opens, ready to practice (as on the web).
 *
 * The chapters turn with a swipe, as in the reader, on the reader's own pager. A plain list of
 * tappable rows took a sideways swipe for a tap, since nothing scrolled to cancel it, and opened
 * the verse under the finger (Andy, 2026-12-29); the pager's pan cancels the tap once it starts.
 */
import { useQuery } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { GestureChapterPager } from '@/components/bible/GestureChapterPager';
import { styles as kit } from '@/components/memorize/kit';
import { MemorizePage, MemorizeScroll } from '@/components/memorize/MemorizePage';
import { Card, Notice, RowCard, text, usePalette } from '@/components/reading-plans/ui';
import { Icon } from '@/components/ui/Icon';
import { getBookById } from '@/constants/bible-books';
import { useOfflineContext } from '@/contexts/OfflineContext';
import { useToast } from '@/contexts/ToastContext';
import { useBibleVersion } from '@/hooks/use-bible-version';
import { useMemorize } from '@/hooks/use-memorize';
import { findSaved, isMemorized } from '@/lib/memorize/progress';
import { withoutVerseMarkers } from '@/lib/memorize/words';
import { bibleChapterQuery, chapterFromQueryData, useBibleTestaments } from '@/src/api/hooks';
import { fontSizes, fontWeights, spacing } from '@/theme/tokens';

export default function MemorizePickVerseScreen() {
  const params = useLocalSearchParams<{ bookId: string; chapter: string }>();
  const seedBookId = Number(params.bookId);
  const seedChapter = Number(params.chapter);
  // The chapter on screen, for the title. The pager owns the position; this follows it.
  const [shown, setShown] = useState({ bookId: seedBookId, chapter: seedChapter });
  const { data: booksMetadata } = useBibleTestaments();
  const book = getBookById(shown.bookId)?.name ?? '';

  const onChapterChange = useCallback((bookId: number, chapter: number) => {
    setShown((was) =>
      was.bookId === bookId && was.chapter === chapter ? was : { bookId, chapter }
    );
    Haptics.selectionAsync().catch(() => {});
  }, []);

  // Stable, so the pager keeps its rendered pages: each page reads everything it needs itself.
  const renderChapterPage = useCallback(
    (bookId: number, chapter: number) => <PickChapter bookId={bookId} chapter={chapter} />,
    []
  );

  return (
    <MemorizePage title={`${book} ${shown.chapter}`} scroll={false} testID="memorize-pick-verse">
      {seedBookId > 0 && seedChapter > 0 ? (
        <GestureChapterPager
          bookId={shown.bookId}
          chapterNumber={shown.chapter}
          seedBookId={seedBookId}
          seedChapterNumber={seedChapter}
          bookName={book}
          booksMetadata={booksMetadata}
          onChapterChange={onChapterChange}
          renderChapterPage={renderChapterPage}
        />
      ) : null}
    </MemorizePage>
  );
}

/** One chapter's verses, each a row to tap. */
function PickChapter({ bookId, chapter }: { bookId: number; chapter: number }) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const { showToast } = useToast();
  const book = getBookById(bookId)?.name ?? '';
  const { bibleVersion } = useBibleVersion();
  const { downloadedBibleBooks } = useOfflineContext();
  const isLocal = (downloadedBibleBooks?.[bibleVersion] ?? []).includes(bookId);
  const memorize = useMemorize({ fetchMissingText: false });
  const [adding, setAdding] = useState<number | null>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    ...bibleChapterQuery(bookId, chapter, bibleVersion, isLocal),
    enabled: bookId > 0 && chapter > 0,
  });
  const verses = (chapterFromQueryData(data)?.sections ?? [])
    .flatMap((section) => section.verses)
    .filter((v) => v.text.trim());

  const choose = async (verse: number) => {
    Haptics.selectionAsync().catch(() => {});
    setAdding(verse);
    const item = await memorize.addPassage(
      { version: bibleVersion, bookId, book, chapter, verseStart: verse, verseEnd: verse },
      'bible_search'
    );
    setAdding(null);
    if (item) router.replace(`/memorize/${item.id}`);
    else showToast(t('memorize.add.load_failed'), { kind: 'error' });
  };

  return (
    <MemorizeScroll>
      {isLoading ? (
        <View style={styles.loading}>
          <ActivityIndicator color={colors.goldText} />
        </View>
      ) : isError || verses.length === 0 ? (
        <Notice
          icon="cloud-offline-outline"
          title={`${book} ${chapter}`}
          body={t('memorize.add.chapter_failed')}
          action={
            <Text style={[text.rowTitle, { color: colors.goldText }]} onPress={() => refetch()}>
              {t('memorize.write.try_again')}
            </Text>
          }
        />
      ) : (
        <View>
          <Text style={[kit.muted, styles.lead, { color: colors.textSecondary }]}>
            {t('memorize.add.choose_verse')}
          </Text>
          <Card>
            {verses.map((verse, i) => {
              const listed = findSaved(memorize.items, {
                version: bibleVersion,
                bookId,
                book,
                chapter,
                verseStart: verse.number,
                verseEnd: verse.number,
              });
              return (
                <RowCard
                  key={verse.number}
                  last={i === verses.length - 1}
                  onPress={
                    adding === null
                      ? listed
                        ? () => router.replace(`/memorize/${listed.id}`)
                        : () => choose(verse.number)
                      : undefined
                  }
                  label={`${book} ${chapter}:${verse.number}`}
                  testID={`memorize-pick-verse-${verse.number}`}
                >
                  <Text style={[styles.number, { color: colors.goldText }]}>{verse.number}</Text>
                  <Text style={[text.body, styles.verse, { color: colors.textPrimary }]}>
                    {withoutVerseMarkers(verse.text)}
                    {listed ? (
                      <Text style={[kit.muted, { color: colors.goldText }]}>
                        {'\n'}
                        {isMemorized(listed)
                          ? t('memorize.add.note_memorized')
                          : t('memorize.add.note_listed')}
                      </Text>
                    ) : null}
                  </Text>
                  {adding === verse.number ? (
                    <ActivityIndicator size="small" color={colors.textTertiary} />
                  ) : listed ? (
                    <Icon
                      name={isMemorized(listed) ? 'checkmark' : 'chevron-forward'}
                      size={20}
                      color={colors.goldText}
                    />
                  ) : null}
                </RowCard>
              );
            })}
          </Card>
        </View>
      )}
    </MemorizeScroll>
  );
}

const styles = StyleSheet.create({
  loading: { paddingVertical: spacing.xxl * 2, alignItems: 'center' },
  lead: { marginBottom: spacing.md },
  number: {
    minWidth: 24,
    alignSelf: 'flex-start',
    paddingTop: spacing.md,
    fontSize: fontSizes.bodySmall,
    fontWeight: fontWeights.semibold,
  },
  verse: { flex: 1, paddingVertical: spacing.md },
});
