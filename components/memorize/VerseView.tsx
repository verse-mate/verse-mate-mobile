import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  Card,
  Chevron,
  PrimaryButton,
  RowCard,
  Section,
  text,
  usePalette,
} from '@/components/reading-plans/ui';
import { ConfirmationModal } from '@/components/ui/ConfirmationModal';
import { Icon, type IconName } from '@/components/ui/Icon';
import { useToast } from '@/contexts/ToastContext';
import { useActiveView } from '@/hooks/bible';
import type { Memorize } from '@/hooks/use-memorize';
import {
  isDue,
  isMemorized,
  isUnlocked,
  MAX_VERSES,
  METHODS,
  type MemorizeItem,
  type Method,
  nextMethod,
  reference,
  sameVerses,
} from '@/lib/memorize/progress';
import { endsMidSentence } from '@/lib/memorize/words';
import {
  fontSizes,
  fontWeights,
  iconSizes,
  interaction,
  pageSpecs,
  radii,
  spacing,
} from '@/theme/tokens';
import { dayLabel, styles as kit, methodLabel, timesLabel } from './kit';

interface Props {
  item: MemorizeItem;
  memorize: Memorize;
  onMethod: (method: Method) => void;
  onOpenItem: (itemId: string) => void;
  onRemoved: () => void;
}

export function VerseView({ item, memorize, onMethod, onOpenItem, onRemoved }: Props) {
  const { t, i18n } = useTranslation();
  const { colors } = usePalette();
  const { showToast } = useToast();
  const { setActiveView } = useActiveView();
  const [confirming, setConfirming] = useState(false);
  const [extending, setExtending] = useState(false);

  const next = nextMethod(item);
  const memorized = isMemorized(item);
  const practiced =
    item.step > 0 || METHODS.some((m) => item.drafts[m] || item.right[m] || item.misses[m]);
  const due = isDue(item);
  const canExtend = !practiced && item.verseEnd - item.verseStart + 1 < MAX_VERSES;
  const name = reference(item);

  const extend = async () => {
    const verseEnd = item.verseEnd + 1;
    const existing = memorize.items.find((i) => sameVerses(i, { ...item, verseEnd }));
    if (existing) return onOpenItem(existing.id);
    setExtending(true);
    const added = await memorize.loadText({ ...item, verseStart: verseEnd, verseEnd });
    setExtending(false);
    if (added) memorize.extend(item.id, verseEnd, `${item.text} ${added}`);
    else showToast(t('memorize.verse.add_next_failed', { verse: verseEnd }), { kind: 'error' });
  };

  const readInsight = async () => {
    // The verse opens in the Bible view with its Verse Insight, whatever view was last open
    await setActiveView('bible');
    const end = item.verseEnd > item.verseStart ? `&endVerse=${item.verseEnd}` : '';
    router.push(`/bible/${item.bookId}/${item.chapter}?verse=${item.verseStart}${end}`);
  };

  const status = !memorized
    ? t('memorize.step_of', { step: item.step + 1, total: METHODS.length })
    : due
      ? t('memorize.verse.memorized_due')
      : t('memorize.verse.memorized_on', {
          day: dayLabel(t, i18n.language, item.nextRefresh ?? ''),
        });
  const action = due
    ? t('memorize.mine.refresh')
    : practiced
      ? t('memorize.mine.continue')
      : t('memorize.mine.start');

  return (
    <View testID="memorize-verse">
      <Card style={styles.hero}>
        <View style={styles.headRow}>
          <Text style={[text.titleSm, styles.grow, { color: colors.textPrimary }]}>{name}</Text>
          <Text style={[styles.version, { color: colors.textSecondary }]}>{item.version}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('memorize.verse.remove')}
            onPress={() => setConfirming(true)}
            hitSlop={12}
            testID="memorize-remove"
            style={({ pressed }) => pressed && { opacity: interaction.pressedOpacity }}
          >
            <Icon name="trash-outline" size={iconSizes.header} color={colors.textSecondary} />
          </Pressable>
        </View>
        <Text selectable style={[kit.verse, styles.verse, { color: colors.textPrimary }]}>
          {item.text}
        </Text>
        <View style={styles.chips}>
          <Chip icon="book-outline" label={t('memorize.verse.explanation')} onPress={readInsight} />
          {canExtend && (
            <Chip
              icon="add"
              label={
                endsMidSentence(item.text)
                  ? t('memorize.verse.add_next_mid', { verse: item.verseEnd + 1 })
                  : t('memorize.verse.add_next', { verse: item.verseEnd + 1 })
              }
              onPress={extend}
              disabled={extending}
              testID="memorize-add-next-verse"
            />
          )}
        </View>
        <View
          style={styles.progress}
          accessible={false}
          importantForAccessibility="no-hide-descendants"
        >
          {METHODS.map((method, i) => (
            <View
              key={method}
              style={[
                styles.segment,
                { backgroundColor: i < item.step ? colors.gold : colors.control },
              ]}
            />
          ))}
        </View>
        <Text
          style={[kit.muted, styles.status, { color: colors.textSecondary }]}
          testID="memorize-status"
        >
          {status}
        </Text>
        {/* A memorized verse asks for nothing until its refresh is due */}
        {(!memorized || due) && (
          <View style={styles.main}>
            <PrimaryButton
              title={t('memorize.verse.go', { action, name: methodLabel(t, next) })}
              onPress={() => onMethod(next)}
              testID="memorize-continue"
            />
          </View>
        )}
      </Card>

      <View style={styles.section}>
        <Section title={t('memorize.verse.practice')}>
          <Card>
            {METHODS.map((method, i) => {
              const open = isUnlocked(item, method);
              const done = i < item.step;
              const current = method === next && !memorized;
              return (
                <RowCard
                  key={method}
                  last={i === METHODS.length - 1}
                  onPress={open ? () => onMethod(method) : undefined}
                  label={methodLabel(t, method)}
                  testID={`memorize-step-${method}`}
                >
                  <View
                    style={[
                      styles.badge,
                      {
                        backgroundColor: done
                          ? colors.goldTint
                          : current
                            ? colors.gold
                            : colors.control,
                      },
                    ]}
                  >
                    {done ? (
                      <Icon name="checkmark" size={16} color={colors.goldText} />
                    ) : (
                      <Text
                        style={[
                          styles.badgeText,
                          { color: current ? colors.onGold : colors.textSecondary },
                        ]}
                      >
                        {i + 1}
                      </Text>
                    )}
                  </View>
                  <View style={[styles.grow, styles.rowText]}>
                    <Text
                      style={[
                        text.rowTitle,
                        { color: open ? colors.textPrimary : colors.textTertiary },
                      ]}
                    >
                      {methodLabel(t, method)}
                    </Text>
                    <Text
                      style={[kit.muted, { color: colors.textSecondary }]}
                      testID={`memorize-count-${method}`}
                    >
                      {open || item.right[method] > 0
                        ? t('memorize.mine.right', { times: timesLabel(t, item.right[method]) })
                        : t('memorize.verse.opens_after')}
                    </Text>
                  </View>
                  {open ? (
                    <Chevron />
                  ) : (
                    <Icon name="lock-closed-outline" size={18} color={colors.textTertiary} />
                  )}
                </RowCard>
              );
            })}
          </Card>
        </Section>
      </View>

      <ConfirmationModal
        visible={confirming}
        icon="trash-outline"
        title={t('memorize.verse.remove_title', { reference: name })}
        message={t('memorize.verse.remove_body')}
        onClose={() => setConfirming(false)}
        buttons={[
          {
            text: t('memorize.verse.cancel'),
            style: 'cancel',
            onPress: () => setConfirming(false),
          },
          {
            text: t('memorize.verse.remove_confirm'),
            style: 'destructive',
            testID: 'memorize-remove-confirm',
            onPress: () => {
              setConfirming(false);
              memorize.remove(item.id);
              onRemoved();
            },
          },
        ]}
      />
    </View>
  );
}

function Chip({
  icon,
  label,
  onPress,
  disabled,
  testID,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
}) {
  const { colors } = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: colors.control,
          opacity: disabled
            ? interaction.disabledOpacity
            : pressed
              ? interaction.pressedOpacity
              : 1,
        },
      ]}
    >
      <Icon name={icon} size={16} color={colors.textPrimary} />
      <Text style={[styles.chipText, { color: colors.textPrimary }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  headRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  grow: { flex: 1 },
  version: { fontSize: fontSizes.caption, fontWeight: fontWeights.semibold },
  verse: { marginTop: spacing.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.md },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: 36,
    paddingHorizontal: spacing.md,
    borderRadius: radii.full,
    flexShrink: 1,
  },
  chipText: { fontSize: fontSizes.bodySmall, flexShrink: 1 },
  progress: { flexDirection: 'row', gap: spacing.xs, marginTop: spacing.lg },
  segment: { flex: 1, height: 6, borderRadius: 3 },
  status: { marginTop: spacing.sm },
  main: { marginTop: spacing.lg },
  section: { marginTop: spacing.xxl },
  hero: { padding: pageSpecs.boxPadding },
  rowText: { paddingVertical: spacing.md },
  badge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontSize: fontSizes.bodySmall, fontWeight: fontWeights.semibold },
});
