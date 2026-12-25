import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { ActiveRow } from '@/app/plans/index';
import {
  Card,
  Header,
  Loading,
  StreakCounter,
  Tabs,
  usePalette,
} from '@/components/reading-plans/ui';
import { usePlanList } from '@/hooks/reading-plans/use-plan-progress';
import { pageSpecs, spacing } from '@/theme/tokens';
import { startsLabel, TODAY } from '../copy';

const TABS = [
  { key: 'my', label: 'My Plans' },
  { key: 'find', label: 'Find Plans' },
  { key: 'completed', label: 'Completed' },
];
const nothing = () => undefined;

export function PlansScreen({ children }: { children?: ReactNode }) {
  const { colors } = usePalette();
  const list = usePlanList({ enabled: true }).data;
  return (
    <View style={[styles.flex, { backgroundColor: colors.backgroundPage }]}>
      <Header
        title="Reading Plans"
        onBack={nothing}
        right={list ? <StreakCounter count={list.currentStreak} onPress={nothing} /> : null}
      />
      <Tabs items={TABS} active="my" onChange={nothing} />
      {list ? (
        <ScrollView contentContainerStyle={styles.list}>
          <Card>
            {list.active.map((run, i) => (
              <ActiveRow
                key={run.subscriptionId}
                run={run}
                last={i === list.active.length - 1}
                starts={run.startDate > TODAY ? startsLabel(run.startDate, TODAY) : undefined}
              />
            ))}
          </Card>
        </ScrollView>
      ) : (
        <Loading />
      )}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  list: { paddingHorizontal: pageSpecs.sidePadding, paddingBottom: spacing.xxl },
});
