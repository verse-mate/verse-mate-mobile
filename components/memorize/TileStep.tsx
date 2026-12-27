import * as Haptics from 'expo-haptics';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { usePalette } from '@/components/reading-plans/ui';
import type { Draft } from '@/lib/memorize/progress';
import {
  chooseBlanks,
  intoParts,
  normalize,
  seededRandom,
  shuffle,
  type Word,
} from '@/lib/memorize/words';
import {
  controlSpecs,
  fontSizes,
  fontWeights,
  interaction,
  lineHeights,
  spacing,
} from '@/theme/tokens';
import { Blank, VerseWords } from './kit';

interface Props {
  words: Word[];
  /** Hide every word (Rebuild it) or about a quarter of them (Fill the blanks). */
  hideAll: boolean;
  draft: Draft | undefined;
  onDraft: (draft: Draft) => void;
  onFinish: (missed: number, total: number) => void;
}

/** Steps 1 and 2: put the missing words back by tapping them, in order. */
export function TileStep({ words, hideAll, draft: saved, onDraft, onFinish }: Props) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const [draft, setDraft] = useState<Draft>(
    () => saved ?? { seed: Math.floor(Math.random() * 2 ** 31), done: [], missed: [] }
  );
  const [wrong, setWrong] = useState<number | null>(null);

  const parts = useMemo(
    () =>
      intoParts(
        hideAll ? words.map((_, i) => i) : chooseBlanks(words, seededRandom(draft.seed))
      ),
    [words, hideAll, draft.seed]
  );
  const order = parts.flat();
  const position = draft.done.length;
  const current = order[position];
  const partIndex = Math.max(
    0,
    parts.findIndex((part) => part.includes(current))
  );
  const bank = useMemo(
    () => shuffle(parts[partIndex] ?? [], seededRandom(draft.seed + partIndex + 1)),
    [parts, partIndex, draft.seed]
  );

  const tap = (tile: number) => {
    if (current === undefined || draft.done.includes(tile)) return;
    // Repeated words are interchangeable: any "the" fits any "the" blank.
    if (normalize(words[tile].text) !== normalize(words[current].text)) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      setWrong(tile);
      if (!draft.missed.includes(current)) {
        const next = { ...draft, missed: [...draft.missed, current] };
        setDraft(next);
        onDraft(next);
      }
      return;
    }
    Haptics.selectionAsync().catch(() => {});
    setWrong(null);
    const next = { ...draft, done: [...draft.done, tile] };
    setDraft(next);
    if (next.done.length === order.length) onFinish(next.missed.length, order.length);
    else onDraft(next);
  };

  return (
    <View>
      <VerseWords
        words={words}
        render={(word, i) => {
          const at = order.indexOf(i);
          if (at < position) return word.text;
          return (
            <Blank
              word={word.text}
              current={at === position}
              label={at === position ? t('memorize.tiles.next_blank') : t('memorize.tiles.blank')}
            />
          );
        }}
      />
      <Text
        accessibilityLiveRegion="polite"
        style={[styles.message, { color: wrong !== null ? colors.error : colors.textSecondary }]}
      >
        {wrong !== null
          ? t('memorize.tiles.wrong', { word: words[wrong].text })
          : parts.length > 1
            ? t('memorize.tiles.part', { part: partIndex + 1, total: parts.length })
            : ' '}
      </Text>
      <View style={styles.bank}>
        {bank.map((tile) => {
          const used = draft.done.includes(tile);
          const isWrong = wrong === tile;
          return (
            <Pressable
              key={tile}
              accessibilityRole="button"
              accessibilityState={{ disabled: used }}
              disabled={used}
              onPress={() => tap(tile)}
              testID="memorize-tile"
              style={({ pressed }) => [
                styles.tile,
                {
                  backgroundColor: colors.card,
                  borderColor: isWrong ? colors.error : colors.borderSecondary,
                  opacity: used ? 0.35 : pressed ? interaction.pressedOpacity : 1,
                },
              ]}
            >
              <Text
                style={[styles.tileText, { color: isWrong ? colors.error : colors.textPrimary }]}
              >
                {words[tile].text}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  message: {
    marginTop: spacing.lg,
    minHeight: lineHeights.bodySmall,
    fontSize: fontSizes.bodySmall,
    lineHeight: lineHeights.bodySmall,
  },
  bank: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  tile: {
    minHeight: controlSpecs.height,
    paddingHorizontal: spacing.lg,
    justifyContent: 'center',
    borderRadius: controlSpecs.radius,
    borderWidth: 1,
  },
  tileText: {
    fontSize: fontSizes.body,
    fontWeight: fontWeights.regular,
  },
});
