import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import type { PlanCard, PlanShelf } from '@/lib/reading-plans/types';
import { pageSpecs, spacing } from '@/theme/tokens';
import { Card, Chevron, PlanCover, RowCard, text, usePalette } from './ui';

export type PlanViewSource = 'catalog' | 'search' | 'my_plans' | 'completed';

export const openPlan = (slug: string, source: PlanViewSource, run?: string) =>
  router.push({ pathname: '/plans/[slug]', params: { slug, source, ...(run ? { run } : {}) } });

export function useShelfTitle() {
  const { t } = useTranslation();
  return ({ slug, title }: Pick<PlanShelf, 'slug' | 'title'>) =>
    t(`reading_plans.shelves.${slug}`, { defaultValue: title });
}

export function PlanResults({ plans, source }: { plans: PlanCard[]; source: PlanViewSource }) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  return (
    <View style={styles.side}>
      <Text style={[text.label, styles.count, { color: colors.textSecondary }]}>
        {t('reading_plans.home.resultCount', { count: plans.length })}
      </Text>
      <Card>
        {plans.map((plan, i) => {
          const days = t('reading_plans.common.days', { count: plan.durationDays });
          return (
            <RowCard
              cover
              key={plan.slug}
              last={i === plans.length - 1}
              label={`${plan.title}, ${days}`}
              onPress={() => openPlan(plan.slug, source)}
              testID={`plans-result-${plan.slug}`}
            >
              <PlanCover slug={plan.slug} title={plan.title} size="row" />
              <View style={styles.rowBody}>
                <Text style={[text.rowTitle, { color: colors.textPrimary }]}>{plan.title}</Text>
                <Text style={[text.label, { color: colors.textSecondary }]}>{days}</Text>
              </View>
              <Chevron />
            </RowCard>
          );
        })}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  side: { paddingHorizontal: pageSpecs.sidePadding },
  count: { marginBottom: spacing.sm },
  rowBody: { flex: 1, gap: spacing.xs },
});
