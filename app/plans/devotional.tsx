import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PlanBar } from '@/components/reading-plans/plan-bar';
import { Header, LoadError, Loading, text, usePalette } from '@/components/reading-plans/ui';
import { QuoteBlock } from '@/components/ui/QuoteBlock';
import { SectionLabel } from '@/components/ui/SectionLabel';
import { Toast } from '@/components/ui/Toast';
import {
  useLeaveGoneRun,
  usePlanDetail,
  usePlanRun,
} from '@/hooks/reading-plans/use-plan-progress';
import { type PlanReadingParams, usePlanReading } from '@/hooks/reading-plans/use-plan-reading';
import { Markdown } from '@/lib/markdown/Markdown';
import { quoteRuleInsets } from '@/lib/text/quote-rule';
import { pageSpecs, spacing, typography } from '@/theme/tokens';

const BAR_ROOM = 120;

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/plans'));

type DevotionalParams = PlanReadingParams & { sample?: string };

function splitPrayer(markdown: string): { body: string; prayer: string | null } {
  const blocks = markdown.trim().split(/\n\s*\n/);
  const last = blocks.at(-1) ?? '';
  if (blocks.length < 2 || !last.startsWith('>')) return { body: markdown, prayer: null };
  const prayer = last
    .split('\n')
    .map((line) => line.replace(/^>\s?/, '').trim())
    .join(' ')
    .trim();
  return { body: blocks.slice(0, -1).join('\n\n'), prayer: prayer || null };
}

export default function PlanDevotional() {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<DevotionalParams>();
  const sample = params.sample;
  const [toast, setToast] = useState<string | null>(null);
  const hideToast = useCallback(() => setToast(null), []);
  const onFailure = useCallback((key: string) => setToast(t(key)), [t]);
  const reading = usePlanReading(params, onFailure);
  const runQuery = usePlanRun(sample ? '' : (params.plan ?? ''));
  const gone = useLeaveGoneRun(sample ? '' : (params.plan ?? ''), runQuery.error);
  const planQuery = usePlanDetail(sample ?? runQuery.data?.slug ?? '');
  const run = runQuery.data;
  const plan = planQuery.data;
  const day = plan?.days.find((d) => d.dayNumber === Number(params.day));
  const devotional = day?.devotional;

  if (!plan || !day || !devotional || (!sample && !run)) {
    const failed = !gone && (runQuery.isError || planQuery.isError);
    return (
      <View style={[styles.flex, { backgroundColor: colors.background }]}>
        <Header
          title={t('reading_plans.devotional.title')}
          onBack={goBack}
          backgroundColor={colors.background}
        />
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

  const { body, prayer } = splitPrayer(devotional.text);
  const prayerText = { ...typography.reading, fontStyle: 'italic' as const };
  const prayerRuleEnd =
    quoteRuleInsets(prayerText.fontSize, prayerText.lineHeight).bottom -
    quoteRuleInsets(typography.label.fontSize, typography.label.lineHeight).bottom;
  const markdownStyles = {
    // Reading text: the reader's size and line height
    body: { ...typography.reading, color: colors.textPrimary },
    heading1: { ...text.title, color: colors.textPrimary, marginBottom: spacing.lg },
    heading2: { ...typography.heading, color: colors.textPrimary, marginBottom: spacing.md },
    paragraph: { marginTop: 0, marginBottom: spacing.lg },
    blockquote: {
      // Drawn by QuoteBlock (gold rule sized to the text); only the spacing is set here
    },
    em: { fontStyle: 'italic' as const },
  };

  return (
    // A reading page: the reader's own surface (the Bible chapters it alternates with use it
    // too), with the header on the same colour
    <View style={[styles.flex, { backgroundColor: colors.background }]}>
      <Header
        title={t('reading_plans.devotional.header', { day: day.dayNumber, plan: plan.title })}
        onBack={goBack}
        backgroundColor={colors.background}
      />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + BAR_ROOM }]}
        testID="plan-devotional"
      >
        <Markdown style={markdownStyles}>{body}</Markdown>
        {prayer ? (
          <QuoteBlock
            fontSize={typography.label.fontSize}
            lineHeight={typography.label.lineHeight}
            trailingSpace={prayerRuleEnd}
            ruleColor={colors.border}
            testID="plan-devotional-prayer"
          >
            <SectionLabel>{t('reading_plans.devotional.prayer')}</SectionLabel>
            <Text style={[prayerText, { color: colors.textPrimary }]}>{prayer}</Text>
          </QuoteBlock>
        ) : null}
        <Text style={[text.caption, { color: colors.textSecondary }]}>{devotional.credit}</Text>
      </ScrollView>
      {reading.bar ? <PlanBar {...reading.bar} docked /> : null}
      <Toast visible={toast !== null} message={toast ?? ''} kind="error" onHide={hideToast} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: {
    paddingHorizontal: pageSpecs.sidePadding,
    paddingTop: pageSpecs.topGap,
    paddingBottom: spacing.xl,
    gap: spacing.lg,
  },
});
