import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PlanBar } from '@/components/reading-plans/plan-bar';
import { Header, LoadError, Loading, text, usePalette } from '@/components/reading-plans/ui';
import { Toast } from '@/components/ui/Toast';
import {
  useLeaveGoneRun,
  usePlanDetail,
  usePlanRun,
} from '@/hooks/reading-plans/use-plan-progress';
import { type PlanReadingParams, usePlanReading } from '@/hooks/reading-plans/use-plan-reading';
import { Markdown } from '@/lib/markdown/Markdown';
import { fontSizes, fontWeights, spacing } from '@/theme/tokens';

const TOAST_MS = 4000;
const BAR_ROOM = 120;

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/plans'));

export default function PlanDevotional() {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<PlanReadingParams>();
  const [toast, setToast] = useState<string | null>(null);
  const hideToast = useCallback(() => setToast(null), []);
  const onFailure = useCallback((key: string) => setToast(t(key)), [t]);
  const reading = usePlanReading(params, onFailure);
  const runQuery = usePlanRun(params.plan ?? '');
  const gone = useLeaveGoneRun(params.plan ?? '', runQuery.error);
  const planQuery = usePlanDetail(runQuery.data?.slug ?? '');
  const run = runQuery.data;
  const day = planQuery.data?.days.find((d) => d.dayNumber === Number(params.day));
  const devotional = day?.devotional;

  if (!run || !day || !devotional) {
    const failed = !gone && (runQuery.isError || planQuery.isError);
    return (
      <View style={[styles.flex, { backgroundColor: colors.background }]}>
        <Header title={t('reading_plans.devotional.title')} onBack={goBack} />
        {failed ? (
          <LoadError
            what={t('reading_plans.errors.whatThisDevotional')}
            onRetry={() => (runQuery.isError ? runQuery.refetch() : planQuery.refetch())}
          />
        ) : (
          <Loading />
        )}
      </View>
    );
  }

  const markdownStyles = {
    body: { fontSize: 18, lineHeight: 30, color: colors.textPrimary },
    heading1: { ...text.title, color: colors.textPrimary, marginBottom: spacing.lg },
    heading2: {
      fontSize: fontSizes.heading2,
      fontWeight: fontWeights.semibold,
      color: colors.textPrimary,
      marginBottom: spacing.md,
    },
    paragraph: { marginTop: 0, marginBottom: spacing.lg },
    blockquote: {
      backgroundColor: 'transparent',
      borderLeftWidth: 3,
      borderLeftColor: colors.border,
      paddingLeft: spacing.lg,
      marginLeft: 0,
    },
    em: { fontStyle: 'italic' as const },
  };

  return (
    <View style={[styles.flex, { backgroundColor: colors.background }]}>
      <Header
        title={t('reading_plans.devotional.header', { day: day.dayNumber, plan: run.title })}
        onBack={goBack}
      />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + BAR_ROOM }]}
        testID="plan-devotional"
      >
        <Markdown style={markdownStyles}>{devotional.text}</Markdown>
        <Text style={[text.caption, { color: colors.textSecondary }]}>{devotional.credit}</Text>
      </ScrollView>
      {reading.bar ? <PlanBar {...reading.bar} docked /> : null}
      <Toast
        visible={toast !== null}
        message={toast ?? ''}
        icon="alert-circle"
        duration={TOAST_MS}
        onHide={hideToast}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: spacing.xl, gap: spacing.lg },
});
