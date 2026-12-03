import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { fontSizes, fontWeights, spacing } from '@/theme/tokens';
import { text, usePalette } from './ui';

type Props = {
  label: string;
  position: number;
  total: number;
  onNext: () => void;
  bottom?: number;
};

export function PlanBar({ label, position, total, onNext, bottom }: Props) {
  const { colors } = usePalette();
  const last = position === total;
  return (
    <View
      role="region"
      aria-label="Today's reading"
      pointerEvents="box-none"
      style={
        bottom === undefined
          ? [
              styles.inFlow,
              { backgroundColor: colors.background, borderTopColor: colors.borderSecondary },
            ]
          : [styles.dock, { bottom }]
      }
    >
      <View
        style={[
          styles.bar,
          {
            backgroundColor: colors.backgroundElevated,
            borderColor: colors.borderSecondary,
            shadowColor: colors.shadow,
          },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back to the plan day"
          onPress={() => router.back()}
          style={styles.info}
        >
          <Text
            numberOfLines={1}
            style={[text.body, { color: colors.textPrimary, fontWeight: fontWeights.semibold }]}
          >
            {label}
          </Text>
          <Text style={[text.caption, { color: colors.textSecondary }]}>
            {position} of {total} in today’s reading
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={last ? `Done, finish ${label}` : `Next, mark ${label} as read`}
          onPress={onNext}
          style={({ pressed }) => [
            styles.next,
            { backgroundColor: colors.gold, opacity: pressed ? 0.8 : 1 },
          ]}
        >
          <Text style={[styles.nextText, { color: colors.onGold }]}>{last ? 'Done' : 'Next'}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  dock: { position: 'absolute', left: 0, right: 0, paddingHorizontal: spacing.md },
  inFlow: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderRadius: 12,
    borderWidth: 1,
    paddingLeft: spacing.lg,
    paddingRight: spacing.sm,
    paddingVertical: spacing.sm,
    shadowOpacity: 1,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  info: { flex: 1, minHeight: 44, justifyContent: 'center' },
  next: {
    minHeight: 44,
    minWidth: 88,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  nextText: { fontSize: fontSizes.body, fontWeight: fontWeights.semibold },
});
