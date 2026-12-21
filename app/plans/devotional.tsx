import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PlanBar } from '@/components/reading-plans/plan-bar';
import {
  Header,
  LoadError,
  Loading,
  Notice,
  text,
  usePalette,
} from '@/components/reading-plans/ui';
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
import { pageSpecs, readingSpecs, spacing, typography } from '@/theme/tokens';

const BAR_ROOM = 120;
const PLAN_SLUG = /^[a-z0-9-]+$/;

const backTo = (sample: string | undefined) => () => {
  if (router.canGoBack()) router.back();
  else if (sample) router.replace({ pathname: '/plans/[slug]', params: { slug: sample } });
  else router.replace('/plans');
};

type DevotionalParams = PlanReadingParams & { sample?: string };

function splitMeditation(markdown: string): { body: string; meditation: string | null } {
  const blocks = markdown.trim().split(/\n\s*\n/);
  const last = blocks.at(-1) ?? '';
  if (blocks.length < 2 || !last.startsWith('>')) return { body: markdown, meditation: null };
  const meditation = last
    .split('\n')
    .map((line) => line.replace(/^>\s?/, '').trim())
    .filter(Boolean)
    .join(' ');
  return { body: blocks.slice(0, -1).join('\n\n'), meditation: meditation || null };
}

export default function PlanDevotional() {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<DevotionalParams>();
  const sampling = params.sample !== undefined;
  const sample =
    typeof params.sample === 'string' && PLAN_SLUG.test(params.sample) ? params.sample : '';
  const goBack = backTo(sample || undefined);
  const [toast, setToast] = useState<string | null>(null);
  const hideToast = useCallback(() => setToast(null), []);
  const onFailure = useCallback((key: string) => setToast(t(key)), [t]);
  const reading = usePlanReading(sampling ? {} : params, onFailure);
  const runQuery = usePlanRun(sampling ? '' : (params.plan ?? ''));
  const gone = useLeaveGoneRun(sampling ? '' : (params.plan ?? ''), runQuery.error);
  const planQuery = usePlanDetail(sampling ? sample : (runQuery.data?.slug ?? ''));
  const run = runQuery.data;
  const plan = planQuery.data;
  const day = plan?.days.find((d) => d.dayNumber === Number(params.day));
  const devotional = day?.devotional;
  const missing = sampling ? !sample || (plan && !devotional) : run && plan && !devotional;

  if (!plan || !day || !devotional || (!sampling && !run)) {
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
        ) : missing ? (
          <Notice
            icon="document-text-outline"
            title={t('reading_plans.devotional.missingTitle')}
            body={t('reading_plans.devotional.missingBody')}
          />
        ) : (
          <Loading />
        )}
      </View>
    );
  }

  const { body, meditation } = splitMeditation(devotional.text);
  const meditationText = { ...typography.reading, fontStyle: 'italic' as const };
  const meditationRuleEnd =
    quoteRuleInsets(meditationText.fontSize, meditationText.lineHeight).bottom -
    quoteRuleInsets(typography.label.fontSize, typography.label.lineHeight).bottom;
  const markdownStyles = {
    // Reading text: the reader's size and line height
    body: { ...typography.reading, color: colors.textPrimary },
    heading1: { ...text.title, color: colors.textPrimary, marginBottom: readingSpecs.headingGap },
    heading2: { ...typography.heading, color: colors.textPrimary, marginBottom: spacing.md },
    paragraph: { marginTop: 0, marginBottom: readingSpecs.paragraphGap },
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
        <View>
          <Markdown style={markdownStyles}>{body}</Markdown>
          {meditation ? (
            <QuoteBlock
              fontSize={typography.label.fontSize}
              lineHeight={typography.label.lineHeight}
              trailingSpace={meditationRuleEnd}
              ruleColor={colors.border}
              testID="plan-devotional-meditation"
            >
              <SectionLabel>{t('reading_plans.devotional.meditation')}</SectionLabel>
              <Text style={[meditationText, { color: colors.textPrimary }]}>{meditation}</Text>
            </QuoteBlock>
          ) : null}
        </View>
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
