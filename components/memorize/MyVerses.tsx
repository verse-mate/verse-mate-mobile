import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import {
  Card,
  Chevron,
  PrimaryButton,
  RowCard,
  Section,
  text,
  usePalette,
} from '@/components/reading-plans/ui';
import { Icon } from '@/components/ui/Icon';
import { useBibleVersion } from '@/hooks/use-bible-version';
import {
  isDue,
  isMemorized,
  isPracticed,
  METHODS,
  type MemorizeItem,
  nextMethod,
  reference,
  upNext,
} from '@/lib/memorize/progress';
import { pageSpecs, spacing } from '@/theme/tokens';
import { dayLabel, styles as kit, stepLabel, timesLabel } from './kit';

const rightCount = (item: MemorizeItem) => METHODS.reduce((sum, m) => sum + item.right[m], 0);

export function MyVerses({
  items,
  onOpenItem,
}: {
  items: MemorizeItem[];
  onOpenItem: (itemId: string) => void;
}) {
  const { t } = useTranslation();
  const { colors } = usePalette();

  const next = upNext(items);
  // The verse up next has its own card, so it is not listed again below
  const rest = items.filter((i) => i.id !== next?.id);
  const learning = rest
    .filter((i) => !isMemorized(i))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const memorized = rest
    .filter(isMemorized)
    .sort((a, b) => (a.nextRefresh ?? '').localeCompare(b.nextRefresh ?? ''));

  if (items.length === 0)
    return (
      <Text style={[text.body, { color: colors.textSecondary }]} testID="memorize-no-verses">
        {t('memorize.mine.none')}
      </Text>
    );

  return (
    <View style={styles.column}>
      {next && (
        <Card style={styles.next}>
          <View testID="memorize-up-next">
            <Text style={[kit.muted, { color: colors.goldText }]}>
              {t('memorize.mine.up_next')}
            </Text>
            <Text style={[text.titleSm, styles.nextRef, { color: colors.textPrimary }]}>
              {reference(next)}
            </Text>
            <Text style={[kit.muted, { color: colors.textSecondary }]}>
              {isDue(next) ? t('memorize.mine.due') : stepLabel(t, nextMethod(next))}
            </Text>
            <View style={styles.nextAction}>
              <PrimaryButton
                title={
                  isDue(next)
                    ? t('memorize.mine.refresh')
                    : next.step > 0
                      ? t('memorize.mine.continue')
                      : t('memorize.mine.start')
                }
                onPress={() => onOpenItem(next.id)}
                testID="memorize-up-next-go"
              />
            </View>
          </View>
        </Card>
      )}
      <Group kind="learning" items={learning} short={4} onOpenItem={onOpenItem} />
      <Group kind="memorized" items={memorized} short={3} onOpenItem={onOpenItem} />
    </View>
  );
}

/** One group of verses, cut to `short` rows until the reader asks for the rest. */
function Group({
  kind,
  items,
  short,
  onOpenItem,
}: {
  kind: 'learning' | 'memorized';
  items: MemorizeItem[];
  short: number;
  onOpenItem: (itemId: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const { colors } = usePalette();
  const { bibleVersion } = useBibleVersion();
  const [all, setAll] = useState(false);
  if (items.length === 0) return null;
  // A button that reveals one row takes the room of the row itself
  const cut = !all && items.length > short + 1;
  const shown = cut ? items.slice(0, short) : items;

  const status = (item: MemorizeItem) => {
    const right = rightCount(item);
    if (isMemorized(item))
      return t('memorize.mine.status_memorized', {
        day: dayLabel(t, i18n.language, item.nextRefresh ?? ''),
      });
    return t('memorize.mine.status_step', {
      step: item.step + 1,
      total: METHODS.length,
      progress: isPracticed(item)
        ? t('memorize.mine.right', { times: timesLabel(t, right) })
        : t('memorize.mine.not_started'),
    });
  };

  return (
    <Section title={`${t(`memorize.mine.${kind}`)} · ${items.length}`}>
      <Card>
        <View testID={`memorize-section-${kind}`}>
          {shown.map((item, i) => (
            <RowCard
              key={item.id}
              last={!cut && i === shown.length - 1}
              onPress={() => onOpenItem(item.id)}
              label={reference(item)}
              testID="memorize-item"
            >
              {isMemorized(item) && (
                <View style={[styles.done, { backgroundColor: colors.gold }]}>
                  <Icon name="checkmark" size={17} color={colors.onGold} />
                </View>
              )}
              <View style={[styles.grow, styles.rowText]}>
                <Text style={[text.rowTitle, { color: colors.textPrimary }]}>
                  {reference(item)}
                  {item.version !== bibleVersion ? (
                    <Text style={{ color: colors.textSecondary }}> {item.version}</Text>
                  ) : null}
                </Text>
                <Text style={[kit.muted, { color: colors.textSecondary }]}>{status(item)}</Text>
              </View>
              <Chevron />
            </RowCard>
          ))}
          {cut && (
            <RowCard
              last
              onPress={() => setAll(true)}
              label={t('memorize.mine.show_all', { count: items.length })}
            >
              <Text style={[text.rowTitle, styles.grow, { color: colors.goldText }]}>
                {t('memorize.mine.show_all', { count: items.length })}
              </Text>
              <Icon name="chevron-down" size={20} color={colors.goldText} />
            </RowCard>
          )}
        </View>
      </Card>
    </Section>
  );
}

const styles = StyleSheet.create({
  column: { gap: pageSpecs.sectionGap },
  next: { padding: pageSpecs.boxPadding },
  nextRef: { marginTop: spacing.xs },
  nextAction: { marginTop: spacing.lg },
  grow: { flex: 1 },
  rowText: { paddingVertical: spacing.md },
  done: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
});
