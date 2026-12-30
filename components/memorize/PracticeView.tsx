import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import {
  Card,
  PrimaryButton,
  SecondaryButton,
  text,
  usePalette,
} from '@/components/reading-plans/ui';
import type { Memorize } from '@/hooks/use-memorize';
import {
  canMoveOn,
  isMemorized,
  METHODS,
  type MemorizeItem,
  type Method,
  PASS_MARK,
  reference,
} from '@/lib/memorize/progress';
import { splitWords } from '@/lib/memorize/words';
import { pageSpecs, spacing } from '@/theme/tokens';
import { dayLabel, styles as kit, methodLabel, stepLabel, timesLabel } from './kit';
import { LettersStep } from './LettersStep';
import { TileStep } from './TileStep';
import { WriteStep } from './WriteStep';

interface Props {
  item: MemorizeItem;
  method: Method;
  memorize: Memorize;
  onMethod: (method: Method) => void;
  onDone: () => void;
}

interface Outcome {
  missed: number;
  total: number;
  firstTime: boolean;
}

/** One practice step, then its result. Mount with a `key` per verse and method. */
export function PracticeView({ item, method, memorize, onMethod, onDone }: Props) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const words = useMemo(() => splitWords(item.text), [item.text]);
  const [round, setRound] = useState(0);
  const [result, setResult] = useState<Outcome | null>(null);
  const { stepStarted } = memorize;

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new round is a new start
  useEffect(() => stepStarted(method), [method, round, stepStarted]);

  const finish = (missed: number, total: number) => {
    const score = (total - missed) / total;
    setResult({ missed, total, firstTime: !isMemorized(item) });
    memorize.record(item.id, method, score >= PASS_MARK, score);
  };
  const again = () => {
    setResult(null);
    setRound((r) => r + 1);
  };
  const step = {
    words,
    draft: item.drafts[method],
    onDraft: (draft: MemorizeItem['drafts'][Method]) => memorize.saveDraft(item.id, method, draft),
  };

  return (
    <View testID={`memorize-practice-${method}`}>
      <Text style={[kit.muted, { color: colors.textSecondary }]}>{stepLabel(t, method)}</Text>
      <Text style={[text.title, styles.title, { color: colors.textPrimary }]}>
        {reference(item)}
      </Text>
      {result ? (
        <Result
          item={item}
          method={method}
          result={result}
          onAgain={again}
          onDone={onDone}
          onNext={(next) => {
            memorize.moveOn(item.id, method);
            onMethod(next);
          }}
        />
      ) : (
        <>
          <Text style={[kit.muted, styles.instruction, { color: colors.textSecondary }]}>
            {t(`memorize.instructions.${method}`)}
          </Text>
          <View style={styles.step}>
            {(method === 'blanks' || method === 'rebuild') && (
              <TileStep key={round} {...step} hideAll={method === 'rebuild'} onFinish={finish} />
            )}
            {method === 'letters' && (
              <LettersStep key={round} {...step} text={item.text} onFinish={finish} />
            )}
            {method === 'write' && (
              <WriteStep
                key={round}
                {...step}
                onMiss={(missed, total) =>
                  memorize.record(item.id, method, false, (total - missed) / total)
                }
                onFinish={() => finish(0, words.length)}
              />
            )}
          </View>
        </>
      )}
    </View>
  );
}

function Result({
  item,
  method,
  result,
  onAgain,
  onDone,
  onNext,
}: {
  item: MemorizeItem;
  method: Method;
  result: Outcome;
  onAgain: () => void;
  onDone: () => void;
  onNext: (method: Method) => void;
}) {
  const { t, i18n } = useTranslation();
  const { colors } = usePalette();
  const right = result.total - result.missed;
  const passed = right / result.total >= PASS_MARK;
  const next = METHODS[METHODS.indexOf(method) + 1] as Method | undefined;
  const showNext = !!next && canMoveOn(item, method);
  const count = t('memorize.result.count', { times: timesLabel(t, item.right[method]) });

  let title: string;
  let body: string;
  if (method === 'write') {
    title = result.firstTime
      ? t('memorize.result.memorized_first')
      : t('memorize.result.every_word');
    body = item.nextRefresh
      ? `${count} ${t('memorize.result.refresh_on', { day: dayLabel(t, i18n.language, item.nextRefresh) })}`
      : count;
  } else {
    title = passed
      ? result.missed === 0
        ? t('memorize.result.every_word')
        : t('memorize.result.well_done')
      : t('memorize.result.not_yet');
    body = `${t('memorize.result.words_right', { right, total: result.total })} ${
      passed ? count : t('memorize.result.needed', { count: Math.ceil(result.total * PASS_MARK) })
    }`;
  }

  return (
    <Card style={styles.result}>
      <View accessibilityLiveRegion="polite" testID="memorize-result">
        <Text style={[text.titleSm, { color: colors.textPrimary }]}>{title}</Text>
        <Text style={[text.body, styles.resultBody, { color: colors.textSecondary }]}>{body}</Text>
        <View style={styles.actions}>
          {method === 'write' ? (
            <>
              <PrimaryButton
                title={t('memorize.result.done')}
                onPress={onDone}
                testID="memorize-done"
              />
              <SecondaryButton title={t('memorize.result.again')} onPress={onAgain} />
            </>
          ) : (
            <>
              {!passed && (
                <PrimaryButton
                  title={t('memorize.result.try_again')}
                  onPress={onAgain}
                  testID="memorize-try-again"
                />
              )}
              {showNext &&
                next &&
                (passed ? (
                  <PrimaryButton
                    title={t('memorize.result.next', { name: methodLabel(t, next) })}
                    onPress={() => onNext(next)}
                    testID="memorize-next-step"
                  />
                ) : (
                  <SecondaryButton
                    title={t('memorize.result.move_on', { name: methodLabel(t, next) })}
                    onPress={() => onNext(next)}
                    testID="memorize-move-on"
                  />
                ))}
              {passed && (
                <SecondaryButton
                  title={t('memorize.result.again')}
                  onPress={onAgain}
                  testID="memorize-again"
                />
              )}
            </>
          )}
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  title: { marginTop: spacing.xs },
  instruction: { marginTop: spacing.xs },
  step: { marginTop: spacing.lg },
  result: { marginTop: spacing.lg, padding: pageSpecs.boxPadding },
  resultBody: { marginTop: spacing.sm },
  actions: { marginTop: spacing.lg, gap: spacing.md },
});
