import { useQuery } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { type ReactNode, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { BibleNavigationModal } from '@/components/bible/BibleNavigationModal';
import { Card, Chevron, RowCard, Section, text, usePalette } from '@/components/reading-plans/ui';
import { Icon } from '@/components/ui/Icon';
import { getBookById } from '@/constants/bible-books';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useLastReadPosition } from '@/hooks/bible';
import { useBibleVersion } from '@/hooks/use-bible-version';
import type { AddedFrom, Memorize } from '@/hooks/use-memorize';
import {
  covers,
  findSaved,
  isMemorized,
  localDay,
  MAX_VERSES,
  type MemorizeItem,
  reference,
  type VerseRef,
} from '@/lib/memorize/progress';
import { popularVerses, TOP_100 } from '@/lib/memorize/suggestions';
import { withoutVerseMarkers } from '@/lib/memorize/words';
import { getBibleVerseOfTheDay } from '@/src/api/generated/sdk.gen';
import { fontSizes, iconSizes, interaction, pageSpecs, spacing } from '@/theme/tokens';
import { styles as kit } from './kit';

const PAGE = 10;

interface Today {
  ref: VerseRef;
  text: string;
}

/** The verse for the reader's calendar day in their version, or null when there is none. */
function useVerseOfTheDay(version: string): Today | null {
  const { user } = useAuth();
  const day = localDay();
  const { data } = useQuery({
    // Each signed-in reader has their own verse of the day
    queryKey: ['memorize', 'verse-of-the-day', day, version, user?.id ?? null],
    staleTime: 60 * 60 * 1000,
    queryFn: async (): Promise<Today | null> => {
      const { data: answer } = await getBibleVerseOfTheDay({
        query: { date: day, bible_version: version },
      });
      if (!answer || !('verses' in answer) || answer.empty !== false || !answer.verses.length)
        return null;
      const { bookId, chapterNumber, verseStart } = answer.reference;
      const verseEnd =
        typeof answer.reference.verseEnd === 'number' ? answer.reference.verseEnd : verseStart;
      if (verseEnd - verseStart >= MAX_VERSES) return null;
      return {
        ref: {
          version: answer.versionKey,
          bookId,
          book: getBookById(bookId)?.name ?? '',
          chapter: chapterNumber,
          verseStart,
          verseEnd,
        },
        text: answer.verses.map((v) => withoutVerseMarkers(v.text)).join(' '),
      };
    },
  });
  return data ?? null;
}

/** Every way to put a verse on the list: the verse of the day, the Bible, and the top 100. */
export function AddVerses({
  memorize,
  onOpenItem,
}: {
  memorize: Memorize;
  onOpenItem: (itemId: string) => void;
}) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const { showToast } = useToast();
  const { bibleVersion } = useBibleVersion();
  const { items } = memorize;
  const today = useVerseOfTheDay(bibleVersion);
  const [count, setCount] = useState(PAGE);
  const [picking, setPicking] = useState(false);
  const { lastPosition } = useLastReadPosition();

  const pickFromBible = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setPicking(true);
  };

  /** A verse found in the search, or a typed reference: on the list, then open */
  const pick = async (bookId: number, chapter: number, verse: number, endVerse?: number) => {
    setPicking(false);
    const item = await memorize.addPassage(
      {
        version: bibleVersion,
        bookId,
        book: getBookById(bookId)?.name ?? '',
        chapter,
        verseStart: verse,
        verseEnd: endVerse ?? verse,
      },
      'bible_search'
    );
    if (item) onOpenItem(item.id);
    else showToast(t('memorize.add.load_failed'), { kind: 'error' });
  };

  const popular = popularVerses(bibleVersion);
  const saved = popular.map((ref) => findSaved(items, ref)).filter((item) => !!item);
  const memorizedCount = saved.filter(isMemorized).length;
  // The verse of the day comes from this list; it is not shown twice
  const listed = popular.filter((ref) => !today || !covers(today.ref, ref));
  const card = (ref: VerseRef, from: AddedFrom) => ({
    verse: ref,
    item: findSaved(items, ref),
    onOpenItem,
    onAdd: async (words: string | null) => {
      const text = words ?? (await memorize.loadText(ref));
      if (text) memorize.add(ref, text, from);
      else showToast(t('memorize.add.load_failed'), { kind: 'error' });
    },
  });

  return (
    <View style={styles.column}>
      {items.length === 0 && (
        <View testID="memorize-empty">
          <Text style={[text.titleSm, { color: colors.textPrimary }]}>
            {t('memorize.empty.title')}
          </Text>
          <Text style={[text.body, styles.lead, { color: colors.textSecondary }]}>
            {t('memorize.empty.body')}
          </Text>
        </View>
      )}

      {today && (
        <Card>
          <View testID="memorize-verse-of-the-day">
            <VerseCard {...card(today.ref, 'verse_of_the_day')} words={today.text} whole last>
              <View style={styles.label}>
                <Icon name="sunny-outline" size={iconSizes.caption} color={colors.goldText} />
                <Text style={[kit.muted, { color: colors.goldText }]}>
                  {t('memorize.add.verse_of_the_day')}
                </Text>
              </View>
            </VerseCard>
          </View>
        </Card>
      )}

      <Card>
        <RowCard
          last
          onPress={pickFromBible}
          label={t('memorize.add.pick_title')}
          testID="memorize-pick"
        >
          <Icon name="book-outline" size={pageSpecs.rowIconSize} color={colors.textPrimary} />
          <View style={[styles.grow, styles.rowText]}>
            <Text style={[text.rowTitle, { color: colors.textPrimary }]}>
              {t('memorize.add.pick_title')}
            </Text>
            <Text style={[kit.muted, { color: colors.textSecondary }]}>
              {t('memorize.add.pick_subtitle')}
            </Text>
          </View>
          <Chevron />
        </RowCard>
      </Card>

      <BibleNavigationModal
        visible={picking}
        bibleOnly
        currentBookId={lastPosition?.bookId ?? 43}
        currentChapter={lastPosition?.chapterNumber ?? 1}
        onClose={() => setPicking(false)}
        // A chapter lists its verses to choose from
        onSelectChapter={(bookId, chapter) => {
          setPicking(false);
          router.push(`/memorize/pick/${bookId}/${chapter}`);
        }}
        onSelectVerse={(bookId, chapter, verse, endVerse) => {
          void pick(bookId, chapter, verse, endVerse);
        }}
      />

      <Section
        title={`${
          popular.length === TOP_100.length ? t('memorize.add.top_100') : t('memorize.add.popular')
        }${
          saved.length === 0
            ? ''
            : ` · ${
                memorizedCount > 0
                  ? t('memorize.add.on_list_memorized', {
                      count: saved.length,
                      memorized: memorizedCount,
                    })
                  : t('memorize.add.on_list', { count: saved.length })
              }`
        }`}
      >
        <Card>
          <View testID="memorize-top-100">
            {listed.slice(0, count).map((ref, i, shown) => (
              <PopularVerse
                key={`${ref.version}:${reference(ref)}`}
                {...card(ref, 'top_100')}
                loadText={memorize.loadText}
                last={i === shown.length - 1 && count >= listed.length}
              />
            ))}
            {count < listed.length && (
              <RowCard
                last
                onPress={() => setCount((c) => c + PAGE * 2)}
                label={t('memorize.add.show_more')}
                testID="memorize-show-more"
              >
                <Text style={[text.rowTitle, styles.grow, { color: colors.goldText }]}>
                  {t('memorize.add.show_more')}
                </Text>
                <Icon name="chevron-down" size={20} color={colors.goldText} />
              </RowCard>
            )}
          </View>
        </Card>
      </Section>
    </View>
  );
}

interface CardProps {
  verse: VerseRef;
  item?: MemorizeItem;
  /** Given the verse's text when the card already has it */
  onAdd: (words: string | null) => Promise<void>;
  onOpenItem: (itemId: string) => void;
}

/** A top 100 verse, which loads its own text. */
function PopularVerse({
  loadText,
  last,
  ...props
}: CardProps & { loadText: Memorize['loadText']; last: boolean }) {
  const [words, setWords] = useState<string | null>();

  // Keyed by its reference, so the verse never changes under a mounted row
  // biome-ignore lint/correctness/useExhaustiveDependencies: loaded once per row
  useEffect(() => {
    let cancelled = false;
    loadText(props.verse).then((found) => {
      if (!cancelled) setWords(found);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return <VerseCard {...props} words={words} last={last} />;
}

/**
 * A verse on offer. The whole card is the button: it adds the verse, or opens one
 * already on the list. The plus turns into an arrow, then a check once memorized.
 */
function VerseCard({
  verse,
  item,
  onAdd,
  onOpenItem,
  words,
  whole = false,
  last,
  children,
}: CardProps & {
  /** Undefined while loading, null when it couldn't be loaded */
  words: string | null | undefined;
  /** All of the text rather than its first two lines */
  whole?: boolean;
  last: boolean;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const [adding, setAdding] = useState(false);
  const name = reference(verse);
  const memorized = !!item && isMemorized(item);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        memorized
          ? t('memorize.add.memorized_label', { reference: name })
          : item
            ? t('memorize.add.listed_label', { reference: name })
            : t('memorize.add.add_label', { reference: name })
      }
      disabled={adding}
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        if (item) return onOpenItem(item.id);
        setAdding(true);
        onAdd(words ?? null).finally(() => setAdding(false));
      }}
      testID={whole ? 'memorize-today' : 'memorize-popular'}
      style={({ pressed }) => [
        styles.card,
        whole && styles.cardTop,
        {
          borderBottomColor: colors.border,
          borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth,
          opacity: adding ? interaction.disabledOpacity : pressed ? interaction.pressedOpacity : 1,
        },
      ]}
    >
      <View style={[styles.grow, styles.rowText]}>
        {children}
        <Text style={[text.rowTitle, { color: colors.textPrimary }]}>
          {name}
          {item ? (
            <Text style={[kit.muted, { color: colors.goldText }]} testID="memorize-saved-note">
              {'  '}
              {memorized ? t('memorize.add.note_memorized') : t('memorize.add.note_listed')}
            </Text>
          ) : null}
        </Text>
        <Text
          numberOfLines={whole ? undefined : 2}
          style={[
            whole ? styles.snippet : kit.muted,
            whole ? text.body : null,
            { color: colors.textSecondary },
          ]}
        >
          {words === undefined ? ' ' : (words ?? t('memorize.add.not_loaded'))}
        </Text>
      </View>
      <View
        style={[styles.plus, { backgroundColor: memorized ? colors.gold : colors.control }]}
        testID="memorize-plus"
      >
        {words === undefined && !item ? (
          <ActivityIndicator size="small" color={colors.textTertiary} />
        ) : (
          <Icon
            name={memorized ? 'checkmark' : item ? 'chevron-forward' : 'add'}
            size={20}
            color={memorized ? colors.onGold : colors.textPrimary}
          />
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  column: { gap: pageSpecs.sectionGap },
  lead: { marginTop: spacing.xs },
  grow: { flex: 1 },
  label: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  snippet: { marginTop: spacing.xs, fontSize: fontSizes.body },
  rowText: { paddingVertical: spacing.md },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: pageSpecs.boxPadding,
  },
  cardTop: { alignItems: 'flex-start', paddingTop: spacing.xs },
  plus: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
