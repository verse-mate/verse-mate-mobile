import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { Icon } from '@/components/ui/Icon';
import type { Streak } from '@/lib/reading-plans/types';
import { fontWeights, iconSizes, radii, spacing } from '@/theme/tokens';
import { formatPlanDate } from './format';
import { text, usePalette } from './ui';

/**
 * The last seven days as a row of dots: gold with a tick for a day that was read, an outline for
 * one that was not, a dashed outline for today while it is still open.
 *
 * `compact` is for a dialog, which is narrower than a drawer: smaller dots, columns that share
 * the width.
 */
export function StreakWeek({ streak, compact }: { streak: Streak; compact?: boolean }) {
  const { t, i18n } = useTranslation();
  const { colors } = usePalette();
  return (
    <View accessibilityRole="list" style={styles.week}>
      {streak.lastSeven.map((d) => {
        const today = d.date === streak.today;
        const date = formatPlanDate(d.date, i18n.language, {
          weekday: 'long',
          month: 'short',
          day: 'numeric',
        });
        const label = d.read
          ? t('reading_plans.streak.dayRead', { date })
          : today
            ? t('reading_plans.streak.dayNotReadYet', { date })
            : t('reading_plans.streak.dayNotRead', { date });
        return (
          <View
            key={d.date}
            accessible
            accessibilityLabel={label}
            style={[
              styles.dayCol,
              compact && styles.dayColCompact,
              compact && (today ? styles.todayCompact : styles.flex),
            ]}
          >
            <View
              style={[
                styles.dot,
                compact && styles.dotCompact,
                d.read
                  ? { backgroundColor: colors.gold, borderColor: colors.gold }
                  : {
                      borderColor: today ? colors.textSecondary : colors.borderSecondary,
                      borderStyle: today ? 'dashed' : 'solid',
                    },
              ]}
            >
              {d.read ? (
                <Icon name="checkmark" size={iconSizes.small} color={colors.onGold} />
              ) : null}
            </View>
            <Text
              numberOfLines={1}
              style={[
                text.caption,
                {
                  // Today's label is gold; the rest are grey
                  color: today ? colors.goldText : colors.textSecondary,
                  fontWeight: today ? fontWeights.semibold : fontWeights.regular,
                },
              ]}
            >
              {today
                ? t('reading_plans.streak.today')
                : formatPlanDate(d.date, i18n.language, { weekday: 'narrow' })}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  week: { flexDirection: 'row', justifyContent: 'space-between' },
  dayCol: { alignItems: 'center', gap: spacing.sm, minWidth: 40 },
  dayColCompact: { minWidth: 0, gap: spacing.xs },
  flex: { flex: 1 },
  todayCompact: { flexShrink: 0 },
  dot: {
    width: 32,
    height: 32,
    borderRadius: radii.full,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotCompact: { width: 28, height: 28 },
});
