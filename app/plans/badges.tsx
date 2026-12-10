import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { BADGE_NAME_KEYS, BadgeMedal } from '@/components/reading-plans/moments';
import { BADGE_LEVELS } from '@/components/reading-plans/plan-flow';
import {
  Card,
  Header,
  LoadError,
  Loading,
  Page,
  PlanProgress,
  PrimaryButton,
  text,
  usePalette,
  WrongDate,
} from '@/components/reading-plans/ui';
import { planLoadFailure, usePlanBadges } from '@/hooks/reading-plans/use-plan-progress';
import type { Badge } from '@/lib/reading-plans/types';
import { fontWeights, spacing } from '@/theme/tokens';

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/plans'));

export default function BadgesView() {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const badges = usePlanBadges();
  return (
    <View style={[styles.flex, { backgroundColor: colors.backgroundSecondary }]}>
      <Header title={t('reading_plans.badges.title')} onBack={goBack} />
      {badges.isPending ? <Loading /> : null}
      {badges.isError && !badges.data ? (
        planLoadFailure(badges.error) === 'wrong-date' ? (
          <WrongDate />
        ) : (
          <LoadError
            what={t('reading_plans.errors.whatYourBadges')}
            onRetry={() => badges.refetch()}
          />
        )
      ) : null}
      {badges.data ? (
        <Page>
          {badges.data.map((badge) => (
            <BadgeCard key={badge.kind} badge={badge} />
          ))}
          <Text style={[text.label, { color: colors.textSecondary }]}>
            {t('reading_plans.badges.levelsNote', { levels: BADGE_LEVELS.join(', ') })}
          </Text>
          {badges.data.every((b) => b.level === null) ? (
            <PrimaryButton
              title={t('reading_plans.common.findAPlan')}
              onPress={() => router.dismissTo({ pathname: '/plans', params: { tab: 'find' } })}
              testID="plans-badges-find"
            />
          ) : null}
        </Page>
      ) : null}
    </View>
  );
}

function BadgeCard({ badge }: { badge: Badge }) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const started = badge.kind === 'plan_started';
  return (
    <Card style={styles.card}>
      <BadgeMedal level={badge.level} />
      <View style={styles.body} testID={`plans-badge-${badge.kind}`}>
        <Text style={[text.titleSm, { color: colors.textPrimary }]}>
          {t(BADGE_NAME_KEYS[badge.kind])}
        </Text>
        {badge.level === null ? (
          <Text style={[text.label, { color: colors.textSecondary }]}>
            {t(
              started
                ? 'reading_plans.badges.earnPlanStarted'
                : 'reading_plans.badges.earnPlanCompleted'
            )}
          </Text>
        ) : (
          <EarnedLines badge={{ ...badge, level: badge.level }} started={started} />
        )}
      </View>
    </Card>
  );
}

function EarnedLines({ badge, started }: { badge: Badge & { level: number }; started: boolean }) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const levelLine = t(
    started ? 'reading_plans.badges.levelStarted' : 'reading_plans.badges.levelFinished',
    { level: badge.level, count: badge.count }
  );
  if (badge.nextLevel === null || badge.remaining === null) {
    return (
      <>
        <Text style={[text.label, { color: colors.textSecondary }]}>{levelLine}</Text>
        <Text style={[text.label, { color: colors.textPrimary, fontWeight: fontWeights.medium }]}>
          {t('reading_plans.badges.highest')}
        </Text>
      </>
    );
  }
  const span = badge.nextLevel - badge.level;
  const percent = Math.round(((badge.count - badge.level) / span) * 100);
  return (
    <>
      <Text style={[text.label, { color: colors.textSecondary }]}>{levelLine}</Text>
      <PlanProgress
        percent={percent}
        label={t('reading_plans.badges.moreToLevel', {
          count: badge.remaining,
          level: badge.nextLevel,
        })}
      />
      <Text style={[text.caption, { color: colors.textSecondary }]}>
        {t('reading_plans.badges.moreToNext', { count: badge.remaining })}
      </Text>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { flexDirection: 'row', gap: spacing.lg, padding: spacing.lg, alignItems: 'flex-start' },
  body: { flex: 1, gap: 6 },
});
