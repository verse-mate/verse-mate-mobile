import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Modal, StyleSheet, Text, View } from 'react-native';
import { fontSizes, fontWeights, spacing } from '@/theme/tokens';
import { type Badge, type Badges, go, type Streak, useApi } from '../api';
import { formatDate } from '../copy';
import {
  Card,
  Header,
  LoadError,
  Loading,
  Page,
  PlanProgress,
  PrimaryButton,
  SecondaryButton,
  Sheet,
  text,
  usePalette,
} from '../ui';

const NAMES = { plan_started: 'Plan Started', plan_completed: 'Plan Completed' } as const;
const EARN = {
  plan_started: 'Start your first plan to earn it.',
  plan_completed: 'Finish your first plan to earn it.',
} as const;
const LEVELS = [1, 3, 5, 10, 25];

export function BadgeMedal({
  level,
  earnedNow,
  earned = true,
}: {
  level: number | null;
  earnedNow?: boolean;
  earned?: boolean;
}) {
  const { colors, mode, tabs } = usePalette();
  if (!earned || level === null) {
    return (
      <View
        accessible
        accessibilityLabel="Not earned yet"
        style={[
          styles.medal,
          { borderWidth: 1, borderColor: colors.border, borderStyle: 'dashed' },
        ]}
      >
        <Ionicons name="ribbon-outline" size={24} color={colors.textTertiary} />
      </View>
    );
  }
  const fill = earnedNow ? colors.gold : mode === 'dark' ? colors.backgroundOverlay : colors.black;
  return (
    <View
      accessible
      accessibilityLabel={`Level ${level}`}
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

export function BadgeMoment({
  kind,
  level,
  onContinue,
}: {
  kind: Badge['kind'];
  level: number;
  onContinue: () => void;
}) {
  const { colors } = usePalette();
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onContinue}>
      <View style={[styles.backdrop, { backgroundColor: colors.backdrop }]}>
        <View
          accessibilityViewIsModal
          style={[styles.moment, { backgroundColor: colors.background }]}
        >
          <BadgeMedal level={level} earnedNow />
          <Text
            accessibilityRole="header"
            style={[text.title, styles.center, { color: colors.textPrimary }]}
          >
            You earned {NAMES[kind]}
          </Text>
          <Text style={[text.body, styles.center, { color: colors.textSecondary }]}>
            Your first plan is underway. Day 1 is ready when you are.
          </Text>
          <View style={styles.full}>
            <PrimaryButton title="Go to Day 1" onPress={onContinue} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const weekday = (iso: string) => formatDate(iso, { weekday: 'narrow' });

export function StreakSheet() {
  const { colors } = usePalette();
  const streak = useApi<Streak>('/reading-plans/me/streak');
  return (
    <Sheet title="Your streak" onClose={() => router.back()}>
      {streak.isPending ? <Loading /> : null}
      {streak.error ? <LoadError what="your streak" onRetry={() => streak.refetch()} /> : null}
      {streak.data ? (
        <View style={styles.sheetBody}>
          <View style={styles.numbers}>
            <View style={styles.number}>
              <Text style={[styles.big, { color: colors.textPrimary }]}>{streak.data.current}</Text>
              <Text style={[text.label, { color: colors.textSecondary }]}>
                {streak.data.current === 1 ? 'day in a row' : 'days in a row'}
              </Text>
            </View>
            <View style={[styles.divider, { backgroundColor: colors.borderSecondary }]} />
            <View style={styles.number}>
              <Text style={[styles.big, { color: colors.textPrimary }]}>{streak.data.best}</Text>
              <Text style={[text.label, { color: colors.textSecondary }]}>best streak</Text>
            </View>
          </View>
          <View accessibilityRole="list" style={styles.week}>
            {streak.data.last_seven.map((d) => {
              const today = d.date === streak.data.today;
              const label = `${formatDate(d.date, { weekday: 'long', month: 'short', day: 'numeric' })}, ${d.read ? 'read' : today ? 'not read yet' : 'not read'}`;
              return (
                <View key={d.date} accessible accessibilityLabel={label} style={styles.dayCol}>
                  <View
                    style={[
                      styles.dot,
                      d.read
                        ? { backgroundColor: colors.textPrimary, borderColor: colors.textPrimary }
                        : {
                            borderColor: today ? colors.textSecondary : colors.borderSecondary,
                            borderStyle: today ? 'dashed' : 'solid',
                          },
                    ]}
                  >
                    {d.read ? (
                      <Ionicons name="checkmark" size={16} color={colors.background} />
                    ) : null}
                  </View>
                  <Text
                    style={[
                      text.caption,
                      {
                        color: today ? colors.textPrimary : colors.textSecondary,
                        fontWeight: today ? fontWeights.semibold : fontWeights.regular,
                        textDecorationLine: today ? 'underline' : 'none',
                      },
                    ]}
                  >
                    {today ? 'Today' : weekday(d.date)}
                  </Text>
                </View>
              );
            })}
          </View>
          <Text style={[text.label, { color: colors.textSecondary }]}>
            {streak.data.current === 0
              ? 'Finish a plan day to start your streak. Each day you finish at least one plan day counts.'
              : 'A day counts when you finish at least one plan day. Read today to keep it going.'}
          </Text>
          <SecondaryButton title="See badges" onPress={() => go('badges/view')} />
        </View>
      ) : null}
    </Sheet>
  );
}

function BadgeCard({ badge }: { badge: Badge }) {
  const { colors } = usePalette();
  const earned = badge.level !== null;
  const top = badge.level === 25;
  const prev = earned ? (badge.level as number) : 0;
  const nextLevel = badge.next_level ?? 25;
  const remaining = nextLevel - badge.count;
  const percent = top ? 100 : Math.round(((badge.count - prev) / (nextLevel - prev)) * 100);
  const noun = badge.kind === 'plan_started' ? 'started' : 'finished';
  return (
    <Card style={styles.badgeCard}>
      <BadgeMedal level={badge.level} earned={earned} />
      <View style={styles.badgeBody}>
        <Text style={[text.titleSm, { color: colors.textPrimary }]}>{NAMES[badge.kind]}</Text>
        {earned ? (
          <>
            <Text style={[text.label, { color: colors.textSecondary }]}>
              Level {badge.level} · {badge.count} {badge.count === 1 ? 'plan' : 'plans'} {noun}
            </Text>
            {top ? (
              <Text
                style={[text.label, { color: colors.textPrimary, fontWeight: fontWeights.medium }]}
              >
                Highest level reached
              </Text>
            ) : (
              <>
                <PlanProgress percent={percent} label={`${remaining} more to level ${nextLevel}`} />
                <Text style={[text.caption, { color: colors.textSecondary }]}>
                  {remaining} more to the next level
                </Text>
              </>
            )}
          </>
        ) : (
          <Text style={[text.label, { color: colors.textSecondary }]}>{EARN[badge.kind]}</Text>
        )}
      </View>
    </Card>
  );
}

export function BadgesScreen() {
  const { colors } = usePalette();
  const badges = useApi<Badges>('/reading-plans/me/badges');
  return (
    <View style={[styles.flex, { backgroundColor: colors.backgroundSecondary }]}>
      <Header title="Badges" back />
      {badges.isPending ? <Loading /> : null}
      {badges.error ? <LoadError what="your badges" onRetry={() => badges.refetch()} /> : null}
      {badges.data ? (
        <Page>
          {badges.data.badges.map((b) => (
            <BadgeCard key={b.kind} badge={b} />
          ))}
          <Text style={[text.label, { color: colors.textSecondary }]}>
            Levels at {LEVELS.join(', ')} plans. Badges stay with your account, even when you stop a
            plan.
          </Text>
          {badges.data.badges.every((b) => b.level === null) ? (
            <PrimaryButton title="Find a plan" onPress={() => go('plans/find')} />
          ) : null}
        </Page>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  full: { alignSelf: 'stretch' },
  center: { textAlign: 'center' },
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
  moment: { borderRadius: 16, padding: spacing.xxl, gap: spacing.md, alignItems: 'center' },
  sheetBody: { paddingHorizontal: spacing.lg, gap: spacing.xl, paddingTop: spacing.sm },
  numbers: { flexDirection: 'row', alignItems: 'center' },
  number: { flex: 1, alignItems: 'center', gap: 2 },
  big: {
    fontSize: fontSizes.displayMedium,
    fontWeight: fontWeights.bold,
    fontVariant: ['tabular-nums'],
  },
  divider: { width: StyleSheet.hairlineWidth, alignSelf: 'stretch' },
  week: { flexDirection: 'row', justifyContent: 'space-between' },
  dayCol: { alignItems: 'center', gap: 6, minWidth: 40 },
  dot: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeCard: {
    flexDirection: 'row',
    gap: spacing.lg,
    padding: spacing.lg,
    alignItems: 'flex-start',
  },
  badgeBody: { flex: 1, gap: 6 },
});
