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
import { covers, localDay, MAX_VERSES, reference, type VerseRef } from '@/lib/memorize/progress';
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
  const added = popular.filter((ref) => items.some((item) => covers(item, ref))).length;

  const addButton = (ref: VerseRef, words: string | null, from: AddedFrom) => (
    <AddButton
      verse={ref}
      itemId={items.find((item) => covers(item, ref))?.id}
      onOpenItem={onOpenItem}
      onAdd={async () => {
        const text = words ?? (await memorize.loadText(ref));
        if (text) memorize.add(ref, text, from);
        else showToast(t('memorize.add.load_failed'), { kind: 'error' });
      }}
    />
  );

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
        <Card style={styles.today}>
          <View style={styles.topRow} testID="memorize-verse-of-the-day">
            <View style={styles.grow}>
              <View style={styles.label}>
                <Icon name="sunny-outline" size={iconSizes.caption} color={colors.goldText} />
                <Text style={[kit.muted, { color: colors.goldText }]}>
                  {t('memorize.add.verse_of_the_day')}
                </Text>
              </View>
              <Text style={[text.rowTitle, styles.ref, { color: colors.textPrimary }]}>
                {reference(today.ref)}
              </Text>
              <Text style={[text.body, styles.snippet, { color: colors.textSecondary }]}>
                {today.text}
              </Text>
            </View>
            {addButton(today.ref, today.text, 'verse_of_the_day')}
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
        }${added > 0 ? ` · ${t('memorize.add.on_list', { count: added })}` : ''}`}
      >
        <Card>
          <View testID="memorize-top-100">
            {popular.slice(0, count).map((ref, i, shown) => (
              <PopularVerse
                key={`${ref.version}:${reference(ref)}`}
                verse={ref}
                memorize={memorize}
                last={i === shown.length - 1 && count >= popular.length}
              >
                {(words) => addButton(ref, words, 'top_100')}
              </PopularVerse>
            ))}
            {count < popular.length && (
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

/** A row showing the start of the verse; tapping it shows the whole verse. */
function PopularVerse({
  verse,
  memorize,
  last,
  children,
}: {
  verse: VerseRef;
  memorize: Memorize;
  last: boolean;
  children: (text: string | null) => ReactNode;
}) {
  const { t } = useTranslation();
  const { colors, mode } = usePalette();
  const [words, setWords] = useState<string | null>();
  const [open, setOpen] = useState(false);
  const { loadText } = memorize;

  // Keyed by its reference, so the verse never changes under a mounted row
  // biome-ignore lint/correctness/useExhaustiveDependencies: loaded once per row
  useEffect(() => {
    let cancelled = false;
    loadText(verse).then((found) => {
      if (!cancelled) setWords(found);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <View
      style={[
        styles.popular,
        {
          borderBottomColor: colors.border,
          borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth,
        },
      ]}
      testID="memorize-popular"
    >
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((o) => !o)}
        style={({ pressed }) => [
          styles.grow,
          styles.rowText,
          pressed && { opacity: interaction.pressedOpacity },
        ]}
      >
        <Text style={[text.rowTitle, { color: colors.textPrimary }]}>{reference(verse)}</Text>
        <Text
          numberOfLines={open && words ? undefined : 1}
          style={[
            open && words ? text.body : kit.muted,
            { color: colors.textSecondary, marginTop: open && words ? spacing.xs : 0 },
          ]}
        >
          {words === undefined ? ' ' : (words ?? t('memorize.add.not_loaded'))}
        </Text>
      </Pressable>
      {words === undefined ? (
        <View style={styles.plus}>
          <ActivityIndicator
            size="small"
            color={mode === 'dark' ? colors.textTertiary : colors.textTertiary}
          />
        </View>
      ) : (
        children(words ?? null)
      )}
    </View>
  );
}

/** Plus adds the verse. Once it is on the list, the check opens it for practice. */
function AddButton({
  verse,
  itemId,
  onAdd,
  onOpenItem,
}: {
  verse: VerseRef;
  itemId?: string;
  onAdd: () => Promise<void>;
  onOpenItem: (itemId: string) => void;
}) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const [adding, setAdding] = useState(false);
  const name = reference(verse);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        itemId
          ? t('memorize.add.listed_label', { reference: name })
          : t('memorize.add.add_label', { reference: name })
      }
      disabled={adding}
      hitSlop={4}
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        if (itemId) return onOpenItem(itemId);
        setAdding(true);
        onAdd().finally(() => setAdding(false));
      }}
      testID="memorize-plus"
      style={({ pressed }) => [
        styles.plus,
        {
          backgroundColor: itemId ? colors.gold : colors.control,
          opacity: adding ? interaction.disabledOpacity : pressed ? interaction.pressedOpacity : 1,
        },
      ]}
    >
      <Icon
        name={itemId ? 'checkmark' : 'add'}
        size={20}
        color={itemId ? colors.onGold : colors.textPrimary}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  column: { gap: pageSpecs.sectionGap },
  lead: { marginTop: spacing.xs },
  today: { padding: pageSpecs.boxPadding },
  topRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  grow: { flex: 1 },
  label: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  ref: { marginTop: spacing.xs },
  snippet: { marginTop: spacing.xs, fontSize: fontSizes.body },
  rowText: { paddingVertical: spacing.md },
  popular: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: pageSpecs.boxPadding,
  },
  plus: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
