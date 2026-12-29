import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import { PlanResults, useShelfTitle } from '@/components/reading-plans/plan-results';
import { Header, LoadError, Loading, usePalette } from '@/components/reading-plans/ui';
import { usePlanCatalog } from '@/hooks/reading-plans/use-plan-progress';
import { planListOf } from '@/lib/reading-plans/shelves';
import { pageSpecs, spacing } from '@/theme/tokens';

const toFindPlans = () => router.dismissTo({ pathname: '/plans', params: { tab: 'find' } });

export default function PlanShelfScreen() {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const { shelf = '' } = useLocalSearchParams<{ shelf: string }>();
  const titleOf = useShelfTitle();
  const catalog = usePlanCatalog();
  const list = catalog.data && planListOf(catalog.data.shelves, shelf);
  const unknown = catalog.isSuccess && !list;
  useFocusEffect(
    useCallback(() => {
      if (unknown) toFindPlans();
    }, [unknown])
  );
  return (
    <View style={[styles.flex, { backgroundColor: colors.backgroundPage }]}>
      <Header title={list ? titleOf(list) : t('reading_plans.common.title')} onBack={toFindPlans} />
      {catalog.isError && !catalog.data ? (
        <LoadError what={t('reading_plans.errors.whatPlans')} onRetry={() => catalog.refetch()} />
      ) : list ? (
        <ScrollView contentContainerStyle={styles.list}>
          <PlanResults plans={list.plans} source="catalog" />
        </ScrollView>
      ) : (
        <Loading />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  list: { paddingTop: pageSpecs.topGap, paddingBottom: spacing.huge },
});
