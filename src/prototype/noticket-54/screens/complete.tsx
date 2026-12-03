import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Modal, StyleSheet, Text, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';
import { spacing } from '@/theme/tokens';
import { go, type RunDay, type RunDetail } from '../api';
import { PlanCover, PrimaryButton, SecondaryButton, text, usePalette } from '../ui';
import { BadgeMedal } from './streak';

export function CompleteModal({ run, day, plan }: { run: RunDetail; day: RunDay; plan?: boolean }) {
  const { colors } = usePalette();
  const next = run.days.find((d) => !d.complete);
  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => router.back()}>
      <View style={[styles.backdrop, { backgroundColor: colors.backdrop }]}>
        <View
          accessibilityViewIsModal
          style={[styles.card, { backgroundColor: colors.background }]}
        >
          <View style={styles.coverSlot}>
            <PlanCover title={run.title} style={run.cover_style} size="card" />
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
          {plan ? (
            <>
              <Text
                accessibilityRole="header"
                style={[text.title, styles.center, { color: colors.textPrimary }]}
              >
                Plan complete
              </Text>
              <Text style={[text.body, styles.center, { color: colors.textSecondary }]}>
                You read all {run.duration} days of {run.title}. It is saved in Completed, and you
                can start it again any time.
              </Text>
              <View style={[styles.badgeRow, { borderColor: colors.borderSecondary }]}>
                <BadgeMedal level={3} earnedNow />
                <View style={styles.flex}>
                  <Text style={[text.titleSm, { color: colors.textPrimary }]}>
                    Plan Completed, level 3
                  </Text>
                  <Text style={[text.label, { color: colors.textSecondary }]}>
                    You have finished 3 plans. 2 more reach level 5.
                  </Text>
                </View>
              </View>
              <View style={styles.actions}>
                <PrimaryButton title="See completed plans" onPress={() => go('plans/completed')} />
              </View>
            </>
          ) : (
            <>
              <Text
                accessibilityRole="header"
                style={[text.title, styles.center, { color: colors.textPrimary }]}
              >
                Day {day.number} complete
              </Text>
              <Text style={[text.body, styles.center, { color: colors.textSecondary }]}>
                {next && next.number < day.number
                  ? `You still have Day ${next.number} to read. Pick it up next.`
                  : `${run.completed_days} of ${run.duration} days read.`}
              </Text>
              <View style={styles.actions}>
                {next ? (
                  <PrimaryButton
                    title={`Continue to Day ${next.number}`}
                    onPress={() => go('day/on-track')}
                  />
                ) : null}
                <SecondaryButton title="Back to plan" onPress={() => go('day/complete')} />
              </View>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  backdrop: { flex: 1, justifyContent: 'center', padding: spacing.xxl },
  card: { borderRadius: 16, padding: spacing.xl, gap: spacing.md, alignItems: 'stretch' },
  coverSlot: { alignSelf: 'center' },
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
  center: { textAlign: 'center' },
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
