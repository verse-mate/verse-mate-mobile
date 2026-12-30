import { router } from 'expo-router';
import { type ReactNode, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { BadgeEmblemKind } from '@/components/reading-plans/badge-emblems';
import {
  type BadgeTier,
  streakProgress,
  TIER_AMOUNTS,
  type TierProgress,
  type TierStep,
  tierProgress,
  tierSteps,
} from '@/components/reading-plans/badge-tiers';
import { BADGE_HERO_SIZE, BadgeMedal } from '@/components/reading-plans/moments';
import {
  Header,
  LoadError,
  Loading,
  Page,
  PlanProgress,
  PrimaryButton,
  Section,
  Sheet,
  text,
  usePalette,
  WrongDate,
} from '@/components/reading-plans/ui';
import { Icon } from '@/components/ui/Icon';
import { Tappable } from '@/components/ui/Tappable';
import { useBookmarks } from '@/hooks/bible/use-bookmarks';
import { useHighlights } from '@/hooks/bible/use-highlights';
import { useNotes } from '@/hooks/bible/use-notes';
import {
  planLoadFailure,
  usePlanBadges,
  usePlanStreak,
} from '@/hooks/reading-plans/use-plan-progress';
import { BIBLE_CHAPTERS, syncBadgeActivity, useBadgeActivity } from '@/lib/badges/activity';
import type { Badge } from '@/lib/reading-plans/types';
import { drawerSpecs, fontWeights, iconSizes, radii, spacing } from '@/theme/tokens';

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/plans'));

const MEDAL_SIZE = 72;

/** The words for an amount of what each badge counts ("3 plans", "7 days in a row", "10% read") */
const AMOUNT_KEYS: Record<BadgeEmblemKind, string> = {
  plan_started: 'reading_plans.badges.tile.plans',
  plan_completed: 'reading_plans.badges.tile.plans',
  streak: 'reading_plans.badges.tile.daysInARow',
  highlights: 'reading_plans.badges.tile.highlights',
  bookmarks: 'reading_plans.badges.tile.bookmarks',
  notes: 'reading_plans.badges.tile.notes',
  whole_bible: 'reading_plans.badges.tile.percentRead',
  listener: 'reading_plans.badges.tile.chaptersHeard',
  word_study: 'reading_plans.badges.tile.words',
};

/** One badge as the page shows it */
type Tile = {
  kind: BadgeEmblemKind;
  name: string;
  /** The line under the name: what has been done so far, or how to start */
  line: string;
  progress: TierProgress;
  /** The four levels, for the details */
  steps: TierStep[];
};

/**
 * The nine badges in their three rows. The two plan badges come from the server; everything else
 * is worked out here: the streak from the streak, the marks from the account's own lists, and
 * the last row from what this phone has recorded.
 */
function useBadgeTiles(planBadges: Badge[]): { title: string; tiles: Tile[] }[] {
  const { t } = useTranslation();
  const streak = usePlanStreak().data ?? { current: 0, best: 0 };
  const highlights = useHighlights().allHighlights.length;
  const bookmarks = useBookmarks().bookmarks.length;
  const notes = useNotes().notes.length;
  const activity = useBadgeActivity();
  useEffect(() => {
    void syncBadgeActivity();
  }, []);

  // A badge that counts one thing: its level and its line both come from that number
  const counted = (kind: BadgeEmblemKind, name: string, count: number, first: string): Tile => ({
    kind,
    name: t(name),
    line: count === 0 ? t(first) : t(AMOUNT_KEYS[kind], { count, percent: count }),
    progress: tierProgress(TIER_AMOUNTS[kind], count),
    steps: tierSteps(TIER_AMOUNTS[kind], count),
  });

  const plans = (kind: 'plan_started' | 'plan_completed') =>
    planBadges.find((b) => b.kind === kind)?.count ?? 0;
  const best = Math.max(streak.best, streak.current);
  const read = Math.min(activity.chaptersRead.length, BIBLE_CHAPTERS);
  // A first chapter is far less than 1%, but it is not nothing
  const percentRead = read === 0 ? 0 : Math.max(1, Math.floor((read / BIBLE_CHAPTERS) * 100));

  return [
    {
      title: t('reading_plans.badges.groupPlans'),
      tiles: [
        counted(
          'plan_started',
          'reading_plans.badges.planStarted',
          plans('plan_started'),
          'reading_plans.badges.tile.startPlan'
        ),
        counted(
          'plan_completed',
          'reading_plans.badges.planCompleted',
          plans('plan_completed'),
          'reading_plans.badges.tile.finishPlan'
        ),
        {
          kind: 'streak',
          name: t('reading_plans.badges.streak'),
          line:
            best === 0
              ? t('reading_plans.badges.tile.streakGoal', { count: TIER_AMOUNTS.streak[0] })
              : t('reading_plans.badges.tile.bestStreak', { count: best }),
          // The level is kept from the best streak; the days still needed count from the one running
          progress: streakProgress(streak),
          steps: tierSteps(TIER_AMOUNTS.streak, best, streak.current),
        },
      ],
    },
    {
      title: t('reading_plans.badges.groupMarks'),
      tiles: [
        counted(
          'highlights',
          'reading_plans.badges.highlights',
          highlights,
          'reading_plans.badges.tile.firstHighlight'
        ),
        counted(
          'bookmarks',
          'reading_plans.badges.bookmarks',
          bookmarks,
          'reading_plans.badges.tile.firstBookmark'
        ),
        counted(
          'notes',
          'reading_plans.badges.notes',
          notes,
          'reading_plans.badges.tile.firstNote'
        ),
      ],
    },
    {
      title: t('reading_plans.badges.groupDeeper'),
      tiles: [
        counted(
          'whole_bible',
          'reading_plans.badges.wholeBible',
          percentRead,
          'reading_plans.badges.tile.firstChapter'
        ),
        counted(
          'listener',
          'reading_plans.badges.listener',
          activity.chaptersHeard.length,
          'reading_plans.badges.tile.firstListen'
        ),
        counted(
          'word_study',
          'reading_plans.badges.wordStudy',
          activity.wordsLookedUp.length,
          'reading_plans.badges.tile.firstWord'
        ),
      ],
    },
  ];
}

export default function BadgesView() {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const badges = usePlanBadges();
  return (
    <View style={[styles.flex, { backgroundColor: colors.backgroundPage }]}>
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
      {badges.data ? <BadgeGrid planBadges={badges.data} /> : null}
    </View>
  );
}

function BadgeGrid({ planBadges }: { planBadges: Badge[] }) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const groups = useBadgeTiles(planBadges);
  const all = groups.flatMap((group) => group.tiles);
  // The badge whose details are open: kept as its kind, so the drawer follows the live numbers
  const [openKind, setOpenKind] = useState<BadgeEmblemKind | null>(null);
  const open = all.find((tile) => tile.kind === openKind);
  return (
    <>
      <Page>
        <Text style={[text.label, { color: colors.textSecondary }]} testID="plans-badges-earned">
          {t('reading_plans.badges.earnedOf', {
            earned: all.filter((tile) => tile.progress.tier !== null).length,
            total: all.length,
          })}
        </Text>
        {groups.map((group) => (
          <Section key={group.title} title={group.title}>
            <View style={styles.row}>
              {group.tiles.map((tile) => (
                <BadgeTile key={tile.kind} tile={tile} onPress={() => setOpenKind(tile.kind)} />
              ))}
            </View>
          </Section>
        ))}
        <Section>
          <Text style={[text.label, { color: colors.textSecondary }]}>
            {t('reading_plans.badges.levelsNote')}
          </Text>
          {planBadges.every((b) => b.level === null) ? (
            <PrimaryButton
              title={t('reading_plans.common.findAPlan')}
              onPress={() => router.dismissTo({ pathname: '/plans', params: { tab: 'find' } })}
              testID="plans-badges-find"
            />
          ) : null}
        </Section>
      </Page>
      {open ? <BadgeDetails tile={open} onClose={() => setOpenKind(null)} /> : null}
    </>
  );
}

/** "38 more to Gold", in the badge's own unit; nothing at platinum */
function useToNext() {
  const { t } = useTranslation();
  return (tile: Tile) =>
    tile.progress.next && tile.progress.remaining !== null
      ? t(
          tile.kind === 'whole_bible'
            ? 'reading_plans.badges.moreToTierPercent'
            : 'reading_plans.badges.moreToTier',
          {
            count: tile.progress.remaining,
            tier: t(`reading_plans.badges.tiers.${tile.progress.next}`),
          }
        )
      : null;
}

function tierName(t: (key: string) => string, tier: BadgeTier | null) {
  return tier ? t(`reading_plans.badges.tiers.${tier}`) : null;
}

const TILE_TEXT_LINES = Platform.OS === 'web' ? 2 : 1;

function BadgeTile({ tile, onPress }: { tile: Tile; onPress: () => void }) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const { tier, percent, next } = tile.progress;
  const toNext = useToNext()(tile);
  const level = tierName(t, tier);
  // The bar is for a badge that is under way: one with nothing done yet shows only how to start,
  // and one at platinum has nowhere left to go
  const showProgress = next !== null && (tier !== null || percent > 0);
  return (
    <Pennant>
      <Tappable
        accessibilityRole="button"
        accessibilityLabel={[
          tile.name,
          level ?? t('reading_plans.badges.notEarned'),
          tile.line,
          tier ? toNext : null,
        ]
          .filter(Boolean)
          .join(', ')}
        accessibilityHint={t('reading_plans.badges.openDetails')}
        onPress={onPress}
        style={styles.tileBody}
        testID={`plans-badge-${tile.kind}`}
      >
        <BadgeMedal kind={tile.kind} tier={tier} size={MEDAL_SIZE} />
        <Text
          style={[text.label, styles.name, { color: colors.textPrimary }]}
          numberOfLines={TILE_TEXT_LINES}
          adjustsFontSizeToFit
          minimumFontScale={0.8}
        >
          {tile.name}
        </Text>
        <Text
          style={[text.caption, styles.line, { color: colors.textSecondary }]}
          numberOfLines={TILE_TEXT_LINES}
          adjustsFontSizeToFit
          minimumFontScale={0.8}
        >
          {tile.line}
        </Text>
        <View style={[styles.progress, !showProgress && styles.hidden]}>
          <PlanProgress percent={percent} label={toNext ?? undefined} />
        </View>
        {/* The level, where the pennant comes to its point. A badge not earned keeps the room. */}
        <Text
          style={[styles.level, { color: colors.goldText }, !level && styles.hidden]}
          numberOfLines={1}
          adjustsFontSizeToFit
        >
          {level ?? ' '}
        </Text>
      </Tappable>
    </Pennant>
  );
}

/**
 * What opens when a badge is tapped: the badge, the level it is at, what it is for, how far the
 * next level is, and the four levels with what each one takes.
 */
function BadgeDetails({ tile, onClose }: { tile: Tile; onClose: () => void }) {
  return (
    <Sheet title={tile.name} onClose={onClose}>
      <BadgeDetailsBody tile={tile} />
    </Sheet>
  );
}

// Its own component so it reads the drawer's colours, which are set inside `Sheet`
function BadgeDetailsBody({ tile }: { tile: Tile }) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const { tier, percent, next } = tile.progress;
  const toNext = useToNext()(tile);
  const percentUnit = tile.kind === 'whole_bible';
  return (
    <View testID="plans-badge-details">
      <View style={styles.hero}>
        <BadgeMedal kind={tile.kind} tier={tier} size={BADGE_HERO_SIZE} />
        <Text
          accessibilityRole="header"
          style={[text.title, styles.center, styles.heroTier, { color: colors.textPrimary }]}
        >
          {tierName(t, tier) ?? t('reading_plans.badges.notEarned')}
        </Text>
        <Text style={[text.body, styles.center, { color: colors.textSecondary }]}>
          {t(`reading_plans.badges.about.${tile.kind}`, {
            chapters: BIBLE_CHAPTERS.toLocaleString('en-US'),
          })}
        </Text>
      </View>
      <View style={styles.detailProgress}>
        {next ? <PlanProgress percent={percent} label={toNext ?? undefined} /> : null}
        <View style={styles.detailLine}>
          <Text style={[text.label, { color: colors.textSecondary }]}>{tile.line}</Text>
          <Text style={[text.label, { color: colors.textSecondary }]}>
            {toNext ?? t('reading_plans.badges.highest')}
          </Text>
        </View>
      </View>
      <View accessibilityRole="list">
        {tile.steps.map((step) => {
          const name = t(`reading_plans.badges.tiers.${step.tier}`);
          const amount = t(AMOUNT_KEYS[tile.kind], { count: step.amount, percent: step.amount });
          const toGo = t(
            percentUnit ? 'reading_plans.badges.toGoPercent' : 'reading_plans.badges.toGo',
            { count: step.toGo }
          );
          return (
            <View
              key={step.tier}
              accessible
              accessibilityLabel={[
                name,
                amount,
                step.reached ? t('reading_plans.badges.earnedLabel') : toGo,
              ].join(', ')}
              // Divider rule: the hairline runs to the drawer's edges, past its side padding
              style={[styles.step, { borderTopColor: colors.borderSecondary }]}
              testID={`plans-badge-step-${step.tier}`}
            >
              <BadgeMedal kind={tile.kind} tier={step.tier} size={40} />
              <View style={styles.stepWords}>
                <View>
                  <Text style={[text.body, styles.stepName, { color: colors.textPrimary }]}>
                    {name}
                  </Text>
                  <Text style={[text.label, { color: colors.textSecondary }]}>{amount}</Text>
                </View>
                {step.reached ? null : (
                  <Text style={[text.label, { color: colors.textSecondary }]}>{toGo}</Text>
                )}
              </View>
              {step.reached ? (
                <View style={[styles.tick, { backgroundColor: colors.gold }]}>
                  <Icon name="checkmark" size={iconSizes.small} color={colors.onGold} />
                </View>
              ) : null}
            </View>
          );
        })}
      </View>
    </View>
  );
}

/** How far the pennant's point drops below its sides */
const POINT = 14;

/**
 * The box a badge sits in: a pennant, square-shouldered at the top and coming to a point at the
 * bottom. Drawn as one outline at the tile's measured size, in the fill and edge of a card.
 */
function Pennant({ children }: { children: ReactNode }) {
  const { colors } = usePalette();
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  return (
    <View
      style={styles.tile}
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        if (size?.width !== width || size?.height !== height) setSize({ width, height });
      }}
    >
      {size ? (
        <Svg width={size.width} height={size.height} style={StyleSheet.absoluteFill}>
          <Path
            d={pennantPath(size.width, size.height)}
            fill={colors.card}
            stroke={colors.control}
            strokeWidth={1}
            strokeLinejoin="round"
          />
        </Svg>
      ) : null}
      {children}
    </View>
  );
}

/** The pennant's outline: the card corner at the top, eased corners where the sides turn in, an eased point */
export function pennantPath(width: number, height: number): string {
  const inset = 0.5;
  const corner = radii.lg;
  const left = inset;
  const right = width - inset;
  const top = inset;
  const shoulder = height - POINT - inset;
  const tipX = width / 2;
  const tipY = height - inset;
  // Along the slope from a shoulder down to the point
  const run = Math.hypot(tipX - left, tipY - shoulder);
  const ux = (tipX - left) / run;
  const uy = (tipY - shoulder) / run;
  const ease = 8;
  const tipEase = 6;
  return [
    `M ${left} ${top + corner}`,
    `A ${corner} ${corner} 0 0 1 ${left + corner} ${top}`,
    `H ${right - corner}`,
    `A ${corner} ${corner} 0 0 1 ${right} ${top + corner}`,
    `V ${shoulder - ease}`,
    `Q ${right} ${shoulder} ${right - ux * ease} ${shoulder + uy * ease}`,
    `L ${tipX + ux * tipEase} ${tipY - uy * tipEase}`,
    `Q ${tipX} ${tipY} ${tipX - ux * tipEase} ${tipY - uy * tipEase}`,
    `L ${left + ux * ease} ${shoulder + uy * ease}`,
    `Q ${left} ${shoulder} ${left} ${shoulder - ease}`,
    'Z',
  ].join(' ');
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  row: { flexDirection: 'row', gap: spacing.sm },
  // Three to a row, all the same width whatever their words. The point is room below the content.
  tile: { flex: 1, minWidth: 0 },
  tileBody: {
    alignItems: 'center',
    paddingTop: spacing.lg,
    paddingBottom: POINT + spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  name: { marginTop: spacing.md, fontWeight: fontWeights.semibold, textAlign: 'center' },
  line: { marginTop: 2, textAlign: 'center' },
  progress: { marginTop: spacing.sm, width: MEDAL_SIZE },
  level: {
    marginTop: spacing.sm,
    fontSize: 11,
    lineHeight: 14,
    fontWeight: fontWeights.semibold,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    textAlign: 'center',
  },
  // Keeps its room, so tiles in a row stay the same height
  hidden: { opacity: 0 },
  hero: { alignItems: 'center', gap: spacing.xs },
  heroTier: { marginTop: spacing.sm },
  detailProgress: { marginTop: spacing.xl, marginBottom: spacing.lg, gap: spacing.sm },
  detailLine: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  step: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    marginHorizontal: -drawerSpecs.sidePadding,
    paddingHorizontal: drawerSpecs.sidePadding,
    paddingVertical: spacing.md,
  },
  stepWords: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: spacing.md,
  },
  stepName: { fontWeight: fontWeights.semibold },
  tick: {
    width: 24,
    height: 24,
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
