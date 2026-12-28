import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { VerseMateTooltip } from '@/components/bible/VerseMateTooltip';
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
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import type { Memorize } from '@/hooks/use-memorize';
import {
  canGrow,
  isDue,
  isMemorized,
  isPracticed,
  isUnlocked,
  METHODS,
  type MemorizeItem,
  type Method,
  mainVerses,
  nextMethod,
  reference,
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
  const { user } = useAuth();
  const [confirming, setConfirming] = useState(false);
  const [changing, setChanging] = useState(false);
  // Verse Insight opens over this page, so closing it comes back here
  const [explaining, setExplaining] = useState(false);

  const next = nextMethod(item);
  const memorized = isMemorized(item);
  const practiced = isPracticed(item);
  const due = isDue(item);
  const name = reference(item);
  const [mainStart, mainEnd] = mainVerses(item);
  const { verseStart, verseEnd } = item;
  const grows = canGrow(item);
  // Verses added before or after the ones the card began with; Remove takes off only these
  const added = Array.from({ length: verseEnd - verseStart + 1 }, (_, i) => verseStart + i).filter(
    (v) => v < mainStart || v > mainEnd
  );
  const addedName = t('memorize.verse.added', {
    count: added.length,
    first: added[0],
    second: added[1],
  });

  /** Gives the card new first and last verses, with their text. */
  const setVerses = async (start: number, end: number) => {
    setChanging(true);
    const words = await memorize.loadText({ ...item, verseStart: start, verseEnd: end });
    setChanging(false);
    if (words) {
      const shown = memorize.resize(item.id, start, end, words);
      if (shown !== item.id) onOpenItem(shown);
    } else if (end > verseEnd) {
      showToast(t('memorize.verse.add_next_failed', { verse: end }), { kind: 'error' });
    } else {
      showToast(t('memorize.add.load_failed'), { kind: 'error' });
    }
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
            accessibilityLabel={
              added.length
                ? t('memorize.verse.remove_added_label', { name: addedName })
                : t('memorize.verse.remove')
            }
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
          <Chip
            icon="book-outline"
            label={t('memorize.verse.explanation')}
            onPress={() => setExplaining(true)}
            testID="memorize-explain"
          />
          {grows && verseStart > 1 && (
            <Chip
              icon="add"
              label={t('memorize.verse.add_previous', { verse: verseStart - 1 })}
              onPress={() => setVerses(verseStart - 1, verseEnd)}
              disabled={changing}
              testID="memorize-add-previous-verse"
            />
          )}
          {grows && (
            <Chip
              icon="add"
              label={
                endsMidSentence(item.text)
                  ? t('memorize.verse.add_next_mid', { verse: verseEnd + 1 })
                  : t('memorize.verse.add_next', { verse: verseEnd + 1 })
              }
              onPress={() => setVerses(verseStart, verseEnd + 1)}
              disabled={changing}
              testID="memorize-add-next-verse"
            />
          )}
          {verseStart < mainStart && (
            <Chip
              icon="remove"
              label={t('memorize.verse.remove_verse', { verse: verseStart })}
              onPress={() => setVerses(verseStart + 1, verseEnd)}
              disabled={changing}
              testID="memorize-remove-first-verse"
            />
          )}
          {verseEnd > mainEnd && (
            <Chip
              icon="remove"
              label={t('memorize.verse.remove_verse', { verse: verseEnd })}
              onPress={() => setVerses(verseStart, verseEnd - 1)}
              disabled={changing}
              testID="memorize-remove-last-verse"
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
        <View style={styles.statusRow}>
          {memorized && <Icon name="checkmark" size={16} color={colors.goldText} />}
          <Text
            style={[kit.muted, styles.grow, { color: colors.textSecondary }]}
            testID="memorize-status"
          >
            {status}
          </Text>
        </View>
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
        title={
          added.length
            ? t('memorize.verse.remove_added_title', { name: addedName })
            : t('memorize.verse.remove_title', { reference: name })
        }
        message={
          added.length
            ? t('memorize.verse.remove_added_body', {
                reference: reference({ ...item, verseStart: mainStart, verseEnd: mainEnd }),
              })
            : t('memorize.verse.remove_body')
        }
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
              if (added.length) return void setVerses(mainStart, mainEnd);
              memorize.remove(item.id);
              onRemoved();
            },
          },
        ]}
      />

      {explaining && (
        <VerseMateTooltip
          visible
          verseNumber={mainStart}
          highlightGroup={null}
          bookId={item.bookId}
          chapterNumber={item.chapter}
          bookName={item.book}
          verseText={item.text}
          source="memorize"
          isLoggedIn={Boolean(user)}
          onClose={() => setExplaining(false)}
        />
      )}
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
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: spacing.sm },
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
