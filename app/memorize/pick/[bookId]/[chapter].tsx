/**
 * Pick from the Bible, once a chapter is chosen: its verses, to tap the one to memorize. The
 * verse goes on the list and opens, ready to practice (as on the web).
 */
import { useQuery } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { styles as kit } from '@/components/memorize/kit';
import { MemorizePage } from '@/components/memorize/MemorizePage';
import { Card, Notice, RowCard, text, usePalette } from '@/components/reading-plans/ui';
import { Icon } from '@/components/ui/Icon';
import { getBookById } from '@/constants/bible-books';
import { useOfflineContext } from '@/contexts/OfflineContext';
import { useToast } from '@/contexts/ToastContext';
import { useBibleVersion } from '@/hooks/use-bible-version';
import { useMemorize } from '@/hooks/use-memorize';
import { findSaved, isMemorized } from '@/lib/memorize/progress';
import { withoutVerseMarkers } from '@/lib/memorize/words';
import { bibleChapterQuery, chapterFromQueryData } from '@/src/api/hooks';
import { fontSizes, fontWeights, spacing } from '@/theme/tokens';

export default function MemorizePickVerseScreen() {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const { showToast } = useToast();
  const params = useLocalSearchParams<{ bookId: string; chapter: string }>();
  const bookId = Number(params.bookId);
  const chapter = Number(params.chapter);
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
    <MemorizePage title={`${book} ${chapter}`} testID="memorize-pick-verse">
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
    </MemorizePage>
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
