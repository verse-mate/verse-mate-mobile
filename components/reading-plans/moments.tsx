import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, StyleSheet, Text, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';
import type { BadgeEarned, BadgeKind, Run } from '@/lib/reading-plans/types';
import { fontSizes, fontWeights, spacing } from '@/theme/tokens';
import { badgeProgress, continueDayAfter } from './plan-flow';
import { PlanCover, PrimaryButton, SecondaryButton, text, usePalette } from './ui';

export const BADGE_NAME_KEYS: Record<BadgeKind, string> = {
  plan_started: 'reading_plans.badges.planStarted',
  plan_completed: 'reading_plans.badges.planCompleted',
};

export function BadgeMedal({ level, earnedNow }: { level: number | null; earnedNow?: boolean }) {
  const { t } = useTranslation();
  const { colors, mode, tabs } = usePalette();
  if (level === null) {
    return (
      <View
        accessible
        accessibilityLabel={t('reading_plans.badges.notEarned')}
        style={[styles.medal, { borderWidth: 1, borderColor: colors.border }]}
      >
        <Ionicons name="ribbon-outline" size={24} color={colors.textTertiary} />
      </View>
    );
  }
  const fill = earnedNow ? colors.gold : mode === 'dark' ? colors.backgroundOverlay : colors.black;
  return (
    <View
      accessible
      accessibilityLabel={t('reading_plans.badges.level', { level })}
      style={[styles.medal, { backgroundColor: fill }]}
    >
      <Text
        style={[styles.medalNumber, { color: earnedNow ? tabs.active.textColor : colors.white }]}
      >
        {level}
      </Text>
    </View>
  );
}

function MomentCard({
  onRequestClose,
  children,
  testID,
  roomy,
}: {
  onRequestClose: () => void;
  children: ReactNode;
  testID: string;
  roomy?: boolean;
}) {
  const { colors } = usePalette();
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onRequestClose}>
      <View style={[styles.backdrop, { backgroundColor: colors.backdrop }]}>
        <View
          accessibilityViewIsModal
          style={[styles.card, roomy && styles.roomy, { backgroundColor: colors.background }]}
          testID={testID}
        >
          {children}
        </View>
      </View>
    </Modal>
  );
}

export function BadgeMoment({ badge, onContinue }: { badge: BadgeEarned; onContinue: () => void }) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const name = t(BADGE_NAME_KEYS[badge.kind]);
  const first = badge.level === 1;
  return (
    <MomentCard onRequestClose={onContinue} testID="plan-badge-moment" roomy>
      <View style={styles.centerSelf}>
        <BadgeMedal level={badge.level} earnedNow />
      </View>
      <Text
        accessibilityRole="header"
        style={[text.title, styles.center, { color: colors.textPrimary }]}
      >
        {first
          ? t('reading_plans.badges.earned', { badge: name })
          : t('reading_plans.complete.badgeLevel', { badge: name, level: badge.level })}
      </Text>
      <Text style={[text.body, styles.center, { color: colors.textSecondary }]}>
        {first
          ? t('reading_plans.badges.firstPlanUnderway')
          : t('reading_plans.badges.startedPlans', { count: badge.level })}
      </Text>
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
        <PlanCover title={run.title} coverStyle={run.coverStyle} size="card" />
      </View>
      <Animated.View
        entering={ZoomIn.duration(320)}
        style={[
          styles.check,
          { backgroundColor: colors.textPrimary, borderColor: colors.background },
        ]}
      >
        <Ionicons name="checkmark" size={30} color={colors.background} />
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

function CompletedBadgeRow({ level }: { level: number }) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const progress = badgeProgress(level);
  return (
    <View style={[styles.badgeRow, { borderColor: colors.borderSecondary }]}>
      <BadgeMedal level={level} earnedNow />
      <View style={styles.flex}>
        <Text style={[text.titleSm, { color: colors.textPrimary }]}>
          {t('reading_plans.complete.badgeLevel', {
            badge: t(BADGE_NAME_KEYS.plan_completed),
            level,
          })}
        </Text>
        <Text style={[text.label, { color: colors.textSecondary }]}>
          {progress
            ? t('reading_plans.badges.finishedPlans', {
                count: level,
                remaining: progress.remaining,
                level: progress.nextLevel,
              })
            : t('reading_plans.badges.finishedPlansHighest', { count: level })}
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
      {level !== null ? <CompletedBadgeRow level={level} /> : null}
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
  medal: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  medalNumber: {
    fontSize: fontSizes.heading2,
    fontWeight: fontWeights.bold,
    fontVariant: ['tabular-nums'],
  },
  backdrop: { flex: 1, justifyContent: 'center', padding: spacing.xxl },
  card: { borderRadius: 16, padding: spacing.xl, gap: spacing.md },
  roomy: { padding: spacing.xxl },
  check: {
    alignSelf: 'center',
    width: 56,
    height: 56,
    borderRadius: 28,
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
    paddingVertical: spacing.md,
  },
  actions: { gap: spacing.md, marginTop: spacing.sm },
});
