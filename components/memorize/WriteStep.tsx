import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { Card, PrimaryButton, usePalette } from '@/components/reading-plans/ui';
import { FocusTextInput } from '@/components/ui/FocusTextInput';
import type { Draft } from '@/lib/memorize/progress';
import { checkWritten, normalize, type Word, type WrittenCheck } from '@/lib/memorize/words';
import { controlSpecs, fontSizes, fontWeights, pageSpecs, spacing } from '@/theme/tokens';
import { styles as kit, VERSE_SIZE, VerseWords } from './kit';

interface Props {
  words: Word[];
  draft: Draft | undefined;
  onDraft: (draft: Draft) => void;
  /** Called on every check that finds something missed. */
  onMiss: (missed: number, total: number) => void;
  onFinish: () => void;
}

/** Step 4, and the refresh: write the whole verse. */
export function WriteStep({ words, draft, onDraft, onMiss, onFinish }: Props) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const [typed, setTyped] = useState(draft?.text ?? '');
  const [check, setCheck] = useState<WrittenCheck | null>(null);

  const handleCheck = () => {
    const result = checkWritten(typed, words);
    if (result.right) return onFinish();
    setCheck(result);
    onMiss(result.missed.length, words.length);
  };

  return (
    <View>
      <FocusTextInput
        multiline
        autoFocus
        maxLength={4000}
        editable={!check}
        value={typed}
        onChangeText={(value) => {
          setTyped(value);
          onDraft({ seed: 0, done: [], missed: [], text: value });
        }}
        accessibilityLabel={t('memorize.write.placeholder')}
        placeholder={t('memorize.write.placeholder')}
        placeholderTextColor={colors.textTertiary}
        autoComplete="off"
        autoCorrect={false}
        autoCapitalize="sentences"
        spellCheck={false}
        importantForAutofill="no"
        textAlignVertical="top"
        testID="memorize-write-input"
        style={[
          styles.input,
          {
            color: colors.textPrimary,
            backgroundColor: colors.card,
            borderColor: colors.borderSecondary,
          },
        ]}
      />
      {check ? (
        <Card style={styles.card}>
          <View accessibilityLiveRegion="polite" testID="memorize-not-quite">
            <Text style={[styles.title, { color: colors.textPrimary }]}>
              {t('memorize.write.not_quite')}
            </Text>
            <Text style={[kit.muted, styles.note, { color: colors.textSecondary }]}>
              {[
                check.missed.length > 0 ? t('memorize.write.missed') : '',
                check.extra.length > 0
                  ? t('memorize.write.extra', { words: check.extra.join(', ') })
                  : '',
              ]
                .filter(Boolean)
                .join(' ')}
            </Text>
            <View style={styles.words}>
              <VerseWords
                words={words}
                render={(word, i) =>
                  check.missed.includes(i) ? (
                    <Text
                      style={[
                        kit.text,
                        {
                          color: colors.error,
                          textDecorationLine: 'underline',
                          textDecorationColor: colors.error,
                        },
                      ]}
                    >
                      {word.text}
                    </Text>
                  ) : (
                    word.text
                  )
                }
              />
            </View>
            <View style={styles.action}>
              <PrimaryButton
                title={t('memorize.write.try_again')}
                onPress={() => setCheck(null)}
                testID="memorize-write-again"
              />
            </View>
          </View>
        </Card>
      ) : (
        <View style={styles.action}>
          <PrimaryButton
            title={t('memorize.write.check')}
            onPress={handleCheck}
            disabled={!normalize(typed)}
            testID="memorize-check"
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  input: {
    marginTop: spacing.md,
    minHeight: VERSE_SIZE.lineHeight * 5,
    padding: spacing.lg,
    paddingTop: spacing.md,
    borderRadius: controlSpecs.radius,
    borderWidth: 1,
    ...VERSE_SIZE,
  },
  card: { marginTop: spacing.md, padding: pageSpecs.boxPadding },
  title: { fontSize: fontSizes.body, fontWeight: fontWeights.semibold },
  note: { marginTop: spacing.xs },
  words: { marginTop: spacing.md },
  action: { marginTop: spacing.lg },
});
