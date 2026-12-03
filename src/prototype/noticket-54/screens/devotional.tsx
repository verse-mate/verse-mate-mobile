import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { spacing } from '@/theme/tokens';
import { type Devotional, go, type RunDetail, useApi } from '../api';
import { PlanBar } from '../plan-bar';
import { Header, LoadError, Loading, text, usePalette } from '../ui';

export function DevotionalPage({ dayNumber }: { dayNumber: number }) {
  const { colors } = usePalette();
  const insets = useSafeAreaInsets();
  const runQuery = useApi<RunDetail>('/reading-plans/me/run');
  const run = runQuery.data;
  if (!run) {
    return (
      <View style={[styles.flex, { backgroundColor: colors.background }]}>
        <Header title="Devotional" back />
        {runQuery.isPending ? (
          <Loading />
        ) : (
          <LoadError what="this devotional" onRetry={() => runQuery.refetch()} />
        )}
      </View>
    );
  }
  const day = run.days[dayNumber - 1];
  const devotional = day.segments[0] as Devotional;
  return (
    <View style={[styles.flex, { backgroundColor: colors.background }]}>
      <Header title={`Day ${day.number} · ${run.title}`} back />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 120 }]}>
        <Text style={[text.label, { color: colors.textSecondary }]}>Devotional</Text>
        <Text accessibilityRole="header" style={[text.title, { color: colors.textPrimary }]}>
          {devotional.heading}
        </Text>
        {devotional.body.map((p) => (
          <Text key={p} style={[styles.paragraph, { color: colors.textPrimary }]}>
            {p}
          </Text>
        ))}
        {devotional.prayer ? (
          <View style={[styles.prayer, { borderLeftColor: colors.border }]}>
            <Text style={[text.section, { color: colors.textSecondary }]}>Prayer</Text>
            <Text style={[styles.paragraph, { color: colors.textPrimary, fontStyle: 'italic' }]}>
              {devotional.prayer}
            </Text>
          </View>
        ) : null}
        <Text style={[text.caption, { color: colors.textSecondary }]}>Plan by VerseMate</Text>
      </ScrollView>
      <PlanBar
        label="Devotional"
        position={1}
        total={day.segments.length}
        onNext={() => go('reader/plan-bar')}
        bottom={insets.bottom + spacing.md}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: spacing.xl, gap: spacing.lg },
  paragraph: { fontSize: 18, lineHeight: 30 },
  prayer: { borderLeftWidth: 3, paddingLeft: spacing.lg, gap: spacing.xs },
});
