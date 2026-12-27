/**
 * Pieces shared by the Memorize pages: labels, the verse laid out word by word, and the
 * styles of the verse and its blanks. The pages themselves use the app's page kit
 * (`components/reading-plans/ui.tsx`).
 */
import type { TFunction } from 'i18next';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { usePalette } from '@/components/reading-plans/ui';
import { localDay, type Method, METHODS } from '@/lib/memorize/progress';
import type { Word } from '@/lib/memorize/words';
import { fontSizes, lineHeights, radii, spacing } from '@/theme/tokens';

export const methodLabel = (t: TFunction, method: Method) => t(`memorize.methods.${method}`);

export const timesLabel = (t: TFunction, n: number) => t('memorize.times', { count: n });

/** "today", "tomorrow" or "on Jan 4" for a local YYYY-MM-DD day. */
export function dayLabel(t: TFunction, language: string, day: string, now = new Date()): string {
  if (day <= localDay(now)) return t('memorize.day.today');
  if (day === localDay(now, 1)) return t('memorize.day.tomorrow');
  let date: string;
  try {
    date = new Date(`${day}T00:00:00`).toLocaleDateString(language, {
      month: 'short',
      day: 'numeric',
    });
  } catch {
    date = day;
  }
  return t('memorize.day.on', { date });
}

export const stepLabel = (t: TFunction, method: Method) =>
  t('memorize.step_named', {
    step: METHODS.indexOf(method) + 1,
    total: METHODS.length,
    name: methodLabel(t, method),
  });

/** The size verses are set in on the Memorize pages */
export const VERSE_SIZE = { fontSize: fontSizes.bodyLarge, lineHeight: 30 };

/**
 * Lays a verse out word by word, wrapping between words; `render` decides what stands in each
 * word's place (the word, a blank, a first-letter hint). A string is set as verse text.
 */
export function VerseWords({
  words,
  render,
}: {
  words: Word[];
  render: (word: Word, index: number) => ReactNode;
}) {
  const { colors } = usePalette();
  const ink = { color: colors.textPrimary };
  return (
    <View style={styles.words} testID="memorize-verse-words">
      {words.map((word, i) => {
        const shown = render(word, i);
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: a verse's words never move
          <View key={i} style={[styles.word, word.space && styles.space]}>
            {word.lead ? <Text style={[styles.text, ink]}>{word.lead}</Text> : null}
            {typeof shown === 'string' ? <Text style={[styles.text, ink]}>{shown}</Text> : shown}
            {word.tail ? <Text style={[styles.text, ink]}>{word.tail}</Text> : null}
          </View>
        );
      })}
    </View>
  );
}

/** A word that is still to come: a line as long as the word, gold where the reader is */
export function Blank({ word, current, label }: { word: string; current: boolean; label: string }) {
  const { colors } = usePalette();
  // About one character's width per letter, never shorter than a short word
  const width = Math.max(2, [...word].length * 0.6 + 0.6) * (VERSE_SIZE.fontSize * 0.95);
  return (
    <View
      accessible
      accessibilityLabel={label}
      style={[
        styles.blank,
        {
          width,
          borderBottomColor: current ? colors.gold : colors.textTertiary,
          backgroundColor: current ? colors.goldTint : 'transparent',
        },
      ]}
    />
  );
}

export const styles = StyleSheet.create({
  words: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-end',
    rowGap: spacing.xs,
  },
  word: {
    flexDirection: 'row',
    alignItems: 'flex-end',
  },
  space: {
    marginRight: 5,
  },
  text: {
    ...VERSE_SIZE,
  },
  blank: {
    height: VERSE_SIZE.lineHeight - 6,
    marginBottom: 3,
    borderBottomWidth: 2,
    borderTopLeftRadius: radii.sm,
    borderTopRightRadius: radii.sm,
  },
  verse: {
    ...VERSE_SIZE,
  },
  muted: {
    fontSize: fontSizes.bodySmall,
    lineHeight: lineHeights.bodySmall,
  },
});
