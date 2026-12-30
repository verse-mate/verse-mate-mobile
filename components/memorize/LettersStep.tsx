import * as Haptics from 'expo-haptics';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { Card, PrimaryButton, SecondaryButton, usePalette } from '@/components/reading-plans/ui';
import { FocusTextInput } from '@/components/ui/FocusTextInput';
import type { Draft } from '@/lib/memorize/progress';
import {
  firstLetterHint,
  isExactWord,
  isRightWord,
  letters,
  normalize,
  startsWrong,
  type Word,
} from '@/lib/memorize/words';
import { controlSpecs, fontSizes, lineHeights, pageSpecs, spacing } from '@/theme/tokens';
import { styles as kit, VerseWords } from './kit';

interface Props {
  text: string;
  words: Word[];
  draft: Draft | undefined;
  onDraft: (draft: Draft) => void;
  onFinish: (missed: number, total: number) => void;
}

const TRIES_PER_WORD = 2;
/** Keystrokes closer together than this belong to the word just finished. */
const SAME_WORD_MS = 500;
const LATIN = /^\p{Script=Latin}/u;

/** Step 3: type each word from its first letter and length. */
export function LettersStep({ text, words, draft: saved, onDraft, onFinish }: Props) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const [ready, setReady] = useState(!!saved);
  const [showVerse, setShowVerse] = useState(true);
  const [draft, setDraft] = useState<Draft>(saved ?? { seed: 0, done: [], missed: [] });
  const [typed, setTyped] = useState('');
  const [tries, setTries] = useState(0);
  // The wrong first letter has been counted; wait for the box to be cleared.
  const [badStart, setBadStart] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  // Moving on happens mid-typing, so the rest of the last word ("into" for "in")
  // must not count against the next one.
  const justMovedOn = useRef(false);
  const lastKeyAt = useRef(0);
  // The text that finished the last word. On a phone the field can still hold it when the next
  // keys arrive ("things" then " " while the clear has not reached the field yet): that text is
  // dropped, so only what follows it counts, whatever letter the next word starts with.
  const finished = useRef('');

  if (!ready) {
    return (
      <View>
        <Text style={[kit.muted, styles.intro, { color: colors.textSecondary }]}>
          {t('memorize.letters.intro')}
        </Text>
        <Card style={styles.card}>
          {showVerse ? (
            <Text style={[kit.verse, { color: colors.textPrimary }]}>{text}</Text>
          ) : (
            <Text style={[styles.say, { color: colors.textSecondary }]}>
              {t('memorize.letters.say')}
            </Text>
          )}
          <View style={styles.cardAction}>
            <SecondaryButton
              title={showVerse ? t('memorize.letters.hide') : t('memorize.letters.show')}
              onPress={() => setShowVerse((v) => !v)}
              testID="memorize-toggle-verse"
            />
          </View>
        </Card>
        <View style={styles.action}>
          <PrimaryButton
            title={t('memorize.letters.ready')}
            onPress={() => setReady(true)}
            testID="memorize-ready"
          />
        </View>
      </View>
    );
  }

  const position = draft.done.length;
  const expected = words[position]?.text ?? '';

  const advance = (missed: number[], note: string | null, finishedText = '') => {
    justMovedOn.current = true;
    finished.current = finishedText;
    setTyped('');
    setTries(0);
    setBadStart(false);
    setMessage(note);
    const next = { ...draft, done: [...draft.done, position], missed };
    setDraft(next);
    if (next.done.length === words.length) onFinish(missed.length, words.length);
    else onDraft(next);
  };

  const miss = (hint: string): boolean => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    const missed = draft.missed.includes(position) ? draft.missed : [...draft.missed, position];
    if (tries + 1 >= TRIES_PER_WORD) {
      advance(missed, t('memorize.letters.was', { word: expected }));
      return true;
    }
    setTries(tries + 1);
    setMessage(hint);
    const next = { ...draft, missed };
    setDraft(next);
    onDraft(next);
    return false;
  };

  const submit = (value: string) => {
    if (!normalize(value)) return setTyped('');
    if (badStart) {
      setBadStart(false);
      return setTyped('');
    }
    if (isRightWord(value, expected)) return advance(draft.missed, null, value);
    miss(t('memorize.letters.not_quite'));
    setTyped('');
  };

  const change = (raw: string) => {
    let value = raw;
    if (finished.current && value.startsWith(finished.current)) {
      value = value.slice(finished.current.length).trimStart();
      if (!value) return setTyped('');
    } else {
      finished.current = '';
    }
    const now = Date.now();
    const leftover = justMovedOn.current && now - lastKeyAt.current < SAME_WORD_MS;
    lastKeyAt.current = now;
    if (leftover && startsWrong(value, expected)) return setTyped('');
    if (/\s$/.test(value)) return submit(value);
    if (!normalize(value)) {
      setBadStart(false);
      return setTyped('');
    }
    justMovedOn.current = false;
    if (isExactWord(value, expected)) return advance(draft.missed, null, raw);
    // A keyboard that spells Hindi or Russian in Latin letters shows them until the word is
    // settled; a phone doesn't say when that is, so Latin letters never judge such a word.
    if (!LATIN.test(expected) && LATIN.test(value)) return setTyped(value);
    if (!badStart && startsWrong(value, expected)) {
      if (miss(t('memorize.letters.starts_with', { letter: letters(expected)[0] }))) return;
      setBadStart(true);
    }
    setTyped(value);
  };

  return (
    <View>
      <VerseWords
        words={words}
        render={(word, i) =>
          i < position ? (
            <Text
              style={[
                kit.text,
                { color: colors.textPrimary },
                draft.missed.includes(i) && {
                  textDecorationLine: 'underline',
                  textDecorationColor: colors.error,
                },
              ]}
            >
              {word.text}
            </Text>
          ) : (
            <Text
              accessibilityLabel={t('memorize.letters.hint', {
                letter: letters(word.text)[0],
                count: letters(word.text).length,
              })}
              style={[
                kit.text,
                styles.hint,
                {
                  color: i === position ? colors.goldText : colors.textTertiary,
                  backgroundColor: i === position ? colors.goldTint : 'transparent',
                },
              ]}
            >
              {firstLetterHint(word.text)}
            </Text>
          )
        }
      />
      <Text accessibilityLiveRegion="polite" style={[styles.message, { color: colors.error }]}>
        {message ?? ' '}
      </Text>
      <View style={styles.row}>
        <FocusTextInput
          autoFocus
          value={typed}
          onChangeText={change}
          onSubmitEditing={() => submit(typed)}
          submitBehavior="submit"
          returnKeyType="next"
          accessibilityLabel={t('memorize.letters.placeholder')}
          placeholder={t('memorize.letters.placeholder')}
          placeholderTextColor={colors.textTertiary}
          autoComplete="off"
          autoCorrect={false}
          autoCapitalize="none"
          spellCheck={false}
          importantForAutofill="no"
          testID="memorize-word-input"
          style={[
            styles.input,
            {
              color: colors.textPrimary,
              backgroundColor: colors.card,
              borderColor: colors.borderSecondary,
            },
          ]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  intro: { marginTop: spacing.sm },
  card: { marginTop: spacing.md, padding: pageSpecs.boxPadding },
  say: {
    paddingVertical: spacing.xxl,
    textAlign: 'center',
    fontSize: fontSizes.body,
  },
  cardAction: { marginTop: spacing.md },
  action: { marginTop: spacing.lg },
  hint: {
    // The underscores of a hint keep their width; letter spacing keeps them apart
    letterSpacing: 1.5,
    borderRadius: 4,
  },
  message: {
    marginTop: spacing.lg,
    minHeight: lineHeights.bodySmall,
    fontSize: fontSizes.bodySmall,
    lineHeight: lineHeights.bodySmall,
  },
  row: { marginTop: spacing.sm },
  input: {
    height: controlSpecs.height,
    paddingHorizontal: spacing.lg,
    borderRadius: controlSpecs.radius,
    borderWidth: 1,
    fontSize: fontSizes.body,
  },
});
