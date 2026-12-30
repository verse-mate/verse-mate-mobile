import { Image } from 'expo-image';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';
import { BlurredBackdrop } from '@/components/ui/BlurredBackdrop';
import { Icon } from '@/components/ui/Icon';
import { SectionLabel } from '@/components/ui/SectionLabel';
import { MODAL_ORIENTATIONS } from '@/constants/modal';
import { usePlanStreak } from '@/hooks/reading-plans/use-plan-progress';
import { ElevatedSurface } from '@/hooks/use-elevated-theme';
import { useModalSideInsets } from '@/hooks/use-modal-side-insets';
import type { BadgeEarned, BadgeKind, Run, Streak } from '@/lib/reading-plans/types';
import { floatingEdge } from '@/theme/recipes';
import { dialogSpecs, iconSizes, LARGE_TEXT, radii, spacing } from '@/theme/tokens';
import {
  type BadgeEmblemKind,
  BLANK_OPACITY,
  badgeBlank,
  badgeCoin,
  badgeScene,
} from './badge-emblems';
import {
  type BadgeTier,
  planTierAt,
  streakTierJustReached,
  TIER_AMOUNTS,
  tierProgress,
  tierSteps,
} from './badge-tiers';
import { continueDayAfter, streakWithToday } from './plan-flow';
import { StreakWeek } from './streak-week';
import { PlanCover, PrimaryButton, SecondaryButton, text, usePalette } from './ui';

/**
 * The one big coin of a badge: at the top of its details drawer and in the dialog that says it was
 * earned. The pictures are 384 px wide, so this is the largest size that stays sharp on a phone.
 */
export const BADGE_HERO_SIZE = 128;

export const BADGE_NAME_KEYS: Record<BadgeKind, string> = {
  plan_started: 'reading_plans.badges.planStarted',
  plan_completed: 'reading_plans.badges.planCompleted',
};

/**
 * A badge: its picture, in the coin of the level reached. Not earned yet, it is the same picture
 * in a blank coin, all grey. Nothing is written on it: the level is said beside it, by whatever
 * holds it (the tile on the Badges page, the sentence in a dialog), and here to a screen reader.
 */
export function BadgeMedal({
  kind,
  tier,
  size = 56,
}: {
  kind: BadgeEmblemKind;
  tier: BadgeTier | null;
  size?: number;
}) {
  const { t } = useTranslation();
  const { mode } = usePalette();
  const box = { width: size, height: size };
  return (
    <View
      accessible
      accessibilityLabel={
        tier ? t(`reading_plans.badges.tiers.${tier}`) : t('reading_plans.badges.notEarned')
      }
      style={box}
    >
      {tier ? (
        <>
          <Image source={badgeScene(kind, tier)} style={box} contentFit="contain" />
          <Image source={badgeCoin(tier)} style={[box, styles.coin]} contentFit="contain" />
        </>
      ) : (
        <Image
          source={badgeBlank(kind)}
          style={[box, { opacity: BLANK_OPACITY[mode === 'dark' ? 'dark' : 'light'] }]}
          contentFit="contain"
        />
      )}
    </View>
  );
}

function MomentCard({
  onRequestClose,
  children,
  testID,
}: {
  onRequestClose: () => void;
  children: ReactNode;
  testID: string;
}) {
  const { colors } = usePalette();
  // A dialog opens in its own window: keep it clear of the side insets (see the hook)
  const modalSideInsets = useModalSideInsets(spacing.xxl);
  return (
    <Modal
      supportedOrientations={MODAL_ORIENTATIONS}
      visible
      transparent
      animationType="fade"
      onRequestClose={onRequestClose}
    >
      <View style={[styles.backdrop, modalSideInsets]}>
        <BlurredBackdrop />
        <View
          accessibilityViewIsModal
          // The same surface as the app's other centred dialogs
          style={[
            styles.card,
            { backgroundColor: colors.backgroundElevated },
            floatingEdge(colors, 'none'),
          ]}
          testID={testID}
        >
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.cardContent}
            alwaysBounceVertical={false}
          >
            <ElevatedSurface>{children}</ElevatedSurface>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

/**
 * The four levels of a badge in a row, each with what it takes. Levels reached show their coin;
 * the ones still ahead show the grey blank, so the row reads as a path with a place on it.
 */
function BadgeLevels({ kind, reached }: { kind: BadgeKind; reached: number }) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const twoByTwo = useWindowDimensions().fontScale > LARGE_TEXT;
  return (
    <View style={[styles.levels, { borderColor: colors.borderSecondary }]}>
      {tierSteps(TIER_AMOUNTS[kind], reached).map((step) => (
        <View key={step.tier} style={[styles.level, twoByTwo && styles.levelHalf]}>
          <BadgeMedal kind={kind} tier={step.reached ? step.tier : null} size={40} />
          <Text
            style={[
              text.label,
              styles.center,
              { color: step.reached ? colors.textPrimary : colors.textSecondary },
            ]}
          >
            {t(`reading_plans.badges.tiers.${step.tier}`)}
          </Text>
          <Text style={[text.caption, styles.center, { color: colors.textSecondary }]}>
            {t('reading_plans.badges.tile.plans', { count: step.amount })}
          </Text>
        </View>
      ))}
    </View>
  );
}

/**
 * Shown when starting a plan earns the Plan Started badge or takes it up a level. It says what
 * this is (a badge), which one, the level reached and why, and how far the next level is.
 */
export function BadgeMoment({ badge, onContinue }: { badge: BadgeEarned; onContinue: () => void }) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const name = t(BADGE_NAME_KEYS[badge.kind]);
  const progress = tierProgress(TIER_AMOUNTS[badge.kind], badge.level);
  const tier = progress.tier;
  const tierName = tier ? t(`reading_plans.badges.tiers.${tier}`) : '';
  return (
    <MomentCard onRequestClose={onContinue} testID="plan-badge-moment">
      <SectionLabel style={[styles.center, styles.flush]}>
        {t(badge.level === 1 ? 'reading_plans.badges.newBadge' : 'reading_plans.badges.newLevel')}
      </SectionLabel>
      <View style={styles.centerSelf}>
        <BadgeMedal kind={badge.kind} tier={tier} size={BADGE_HERO_SIZE} />
      </View>
      <View style={styles.momentHead}>
        <Text
          accessibilityRole="header"
          style={[text.title, styles.center, { color: colors.textPrimary }]}
        >
          {name}
        </Text>
        <Text style={[text.titleSm, styles.center, { color: colors.textSecondary }]}>
          {t('reading_plans.badges.tierBadge', { tier: tierName })}
        </Text>
      </View>
      <Text style={[text.body, styles.center, { color: colors.textSecondary }]}>
        {t('reading_plans.badges.startedPlansWhy', { count: badge.level })}{' '}
        {progress.next && progress.remaining !== null
          ? t('reading_plans.badges.startMoreToTier', {
              count: progress.remaining,
              tier: t(`reading_plans.badges.tiers.${progress.next}`),
            })
          : t('reading_plans.badges.highestWhy')}
      </Text>
      <BadgeLevels kind={badge.kind} reached={badge.level} />
      <PrimaryButton
        title={t('reading_plans.badges.goToDay1')}
        onPress={onContinue}
        testID="plan-badge-continue"
      />
    </MomentCard>
  );
}

function CompleteHead({ run }: { run: Run }) {
  const { colors } = usePalette();
  return (
    <>
      <View style={styles.centerSelf}>
        <PlanCover slug={run.slug} title={run.title} size="moment" />
      </View>
      <Animated.View
        entering={ZoomIn.duration(320)}
        style={[
          styles.check,
          // The ring is the dialog's own surface
          { backgroundColor: colors.gold, borderColor: colors.backgroundElevated },
        ]}
      >
        <Icon name="checkmark" size={iconSizes.large} color={colors.onGold} />
      </Animated.View>
    </>
  );
}

export function DayCompleteModal({
  run,
  dayNumber,
  onContinue,
  onBack,
}: {
  run: Run;
  dayNumber: number;
  onContinue: (day: number) => void;
  onBack: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const next = continueDayAfter(run, dayNumber);
  const done = run.days.filter((d) => d.complete).length;
  // Finishing a day is what a streak is made of, so the dialog shows it
  const streak = usePlanStreak().data;
  return (
    <MomentCard onRequestClose={onBack} testID="plan-day-complete">
      <CompleteHead run={run} />
      <Text
        accessibilityRole="header"
        style={[text.title, styles.center, { color: colors.textPrimary }]}
      >
        {t('reading_plans.complete.dayTitle', { day: dayNumber })}
      </Text>
      <Text style={[text.body, styles.center, { color: colors.textSecondary }]}>
        {next !== null && next < dayNumber
          ? t('reading_plans.complete.stillToRead', { day: next })
          : t('reading_plans.complete.daysRead', { done, total: run.durationDays })}
      </Text>
      {streak ? <DayStreak streak={streakWithToday(streak)} /> : null}
      <View style={styles.actions}>
        {next !== null ? (
          <PrimaryButton
            title={t('reading_plans.complete.continueTo', { day: next })}
            onPress={() => onContinue(next)}
            testID="plan-day-complete-continue"
          />
        ) : null}
        <SecondaryButton
          title={t('reading_plans.complete.backToPlan')}
          onPress={onBack}
          testID="plan-day-complete-back"
        />
      </View>
    </MomentCard>
  );
}

/**
 * The streak in the "Day complete" dialog: how many days in a row, and the week as dots. On the
 * day the streak reaches a badge level the flame gives way to the badge itself.
 */
function DayStreak({ streak }: { streak: Streak }) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  if (streak.current < 1) return null;
  const tier = streakTierJustReached(streak);
  return (
    <View
      style={[styles.streak, { borderColor: colors.borderSecondary }]}
      testID="plan-day-complete-streak"
    >
      <View style={styles.streakLine}>
        {tier !== null ? (
          <BadgeMedal kind="streak" tier={tier} size={44} />
        ) : (
          <Icon name="flame-outline" size={iconSizes.control} color={colors.gold} />
        )}
        <Text style={[text.titleSm, { color: colors.textPrimary }]}>
          {tier !== null
            ? t('reading_plans.complete.badgeTier', {
                badge: t('reading_plans.badges.streak'),
                tier: t(`reading_plans.badges.tiers.${tier}`),
              })
            : t('reading_plans.complete.streak', { count: streak.current })}
        </Text>
      </View>
      <StreakWeek streak={streak} compact />
    </View>
  );
}

/** The Plan Completed badge, on the plan that takes it to a new level */
function CompletedBadgeRow({ count, tier }: { count: number; tier: BadgeTier }) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const progress = tierProgress(TIER_AMOUNTS.plan_completed, count);
  return (
    <View style={[styles.badgeRow, { borderColor: colors.borderSecondary }]}>
      <BadgeMedal kind="plan_completed" tier={tier} />
      <View style={styles.flex}>
        <Text style={[text.titleSm, { color: colors.textPrimary }]}>
          {t('reading_plans.complete.badgeTier', {
            badge: t(BADGE_NAME_KEYS.plan_completed),
            tier: t(`reading_plans.badges.tiers.${tier}`),
          })}
        </Text>
        <Text style={[text.label, { color: colors.textSecondary }]}>
          {progress.next && progress.remaining !== null
            ? t('reading_plans.badges.finishedPlansTier', {
                count,
                remaining: progress.remaining,
                tier: t(`reading_plans.badges.tiers.${progress.next}`),
              })
            : t('reading_plans.badges.finishedPlansHighest', { count })}
        </Text>
      </View>
    </View>
  );
}

export function PlanCompleteModal({
  run,
  badges,
  onSeeCompleted,
  onClose,
}: {
  run: Run;
  badges: BadgeEarned[];
  onSeeCompleted: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const completedLevels = badges.filter((b) => b.kind === 'plan_completed').map((b) => b.level);
  const level = completedLevels.length > 0 ? Math.max(...completedLevels) : null;
  // Only a plan that reaches a new level shows the badge (the server also marks 5, which is none)
  const tier = level !== null ? planTierAt(level) : null;
  return (
    <MomentCard onRequestClose={onClose} testID="plan-complete">
      <CompleteHead run={run} />
      <Text
        accessibilityRole="header"
        style={[text.title, styles.center, { color: colors.textPrimary }]}
      >
        {t('reading_plans.complete.planTitle')}
      </Text>
      <Text style={[text.body, styles.center, { color: colors.textSecondary }]}>
        {t('reading_plans.complete.planBody', { total: run.durationDays, plan: run.title })}
      </Text>
      {level !== null && tier ? <CompletedBadgeRow count={level} tier={tier} /> : null}
      <View style={styles.actions}>
        <PrimaryButton
          title={t('reading_plans.complete.seeCompleted')}
          onPress={onSeeCompleted}
          testID="plan-complete-see-completed"
        />
      </View>
    </MomentCard>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  centerSelf: { alignSelf: 'center' },
  // The label's own gap below is for a page section; here the card's gap does that job
  flush: { marginBottom: 0 },
  // The badge's name with its level right under it, read as one
  momentHead: { gap: spacing.xs },
  // The four levels side by side, set off by a hairline above
  levels: {
    flexWrap: 'wrap',
    rowGap: spacing.md,
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: spacing.lg,
    marginTop: spacing.xs,
    marginBottom: spacing.sm,
  },
  level: { flex: 1, alignItems: 'center', gap: spacing.xs },
  levelHalf: { flexBasis: '45%' },
  coin: { position: 'absolute', left: 0, top: 0 },
  backdrop: { flex: 1, justifyContent: 'center', padding: spacing.xxl },
  // The corner of every dialog, which is the drawer's
  card: { borderRadius: dialogSpecs.radius, maxHeight: '100%', overflow: 'hidden' },
  scroll: { flexGrow: 0, flexShrink: 1 },
  cardContent: { padding: dialogSpecs.padding, gap: spacing.md },
  check: {
    alignSelf: 'center',
    width: 56,
    height: 56,
    borderRadius: radii.full,
    borderWidth: 4,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.xs,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    // Divider rule: both hairlines run to the dialog's edges, past its padding (`card`)
    marginHorizontal: -dialogSpecs.padding,
    paddingHorizontal: dialogSpecs.padding,
    paddingVertical: spacing.md,
  },
  streak: {
    gap: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    // Divider rule, as above: the hairlines run to the dialog's edges
    marginHorizontal: -dialogSpecs.padding,
    paddingHorizontal: dialogSpecs.padding,
    paddingVertical: spacing.lg,
    marginTop: spacing.xs,
  },
  streakLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  actions: { gap: spacing.md, marginTop: spacing.sm },
});
