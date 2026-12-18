/**
 * What a badge is drawn from.
 *
 * The picture says which badge it is; the metal says the level. Each badge has its picture drawn
 * four times, once in the tones of each metal (bronze, silver, gold, platinum) and nothing else,
 * and each level has one coin (one more star at the top each time) that the app lays over the
 * picture. So a badge is one metal all through, and the level reads at any size. A badge not
 * earned yet is its picture in a blank coin, all in grey. No words or numbers in the pictures.
 *
 * Drawn by `badge_patches.py app` (kept with the plan cover script); re-run it rather than
 * editing a file.
 */
import type { BadgeKind } from '@/lib/reading-plans/types';
import type { BadgeTier } from './badge-tiers';

/**
 * Every badge. The server counts the two plan badges; the app works out the streak from the
 * streak, the three "marks" from the account's own lists, and the last three from what the phone
 * has recorded (`lib/badges/activity.ts`).
 */
export type BadgeEmblemKind =
  | BadgeKind
  | 'streak'
  | 'highlights'
  | 'bookmarks'
  | 'notes'
  | 'whole_bible'
  | 'listener'
  | 'word_study';

const scenes: Record<BadgeEmblemKind, Record<BadgeTier, number>> = {
  plan_started: {
    bronze: require('../../assets/images/badges/scene-plan-started-bronze.webp'),
    silver: require('../../assets/images/badges/scene-plan-started-silver.webp'),
    gold: require('../../assets/images/badges/scene-plan-started-gold.webp'),
    platinum: require('../../assets/images/badges/scene-plan-started-platinum.webp'),
  },
  plan_completed: {
    bronze: require('../../assets/images/badges/scene-plan-completed-bronze.webp'),
    silver: require('../../assets/images/badges/scene-plan-completed-silver.webp'),
    gold: require('../../assets/images/badges/scene-plan-completed-gold.webp'),
    platinum: require('../../assets/images/badges/scene-plan-completed-platinum.webp'),
  },
  streak: {
    bronze: require('../../assets/images/badges/scene-streak-bronze.webp'),
    silver: require('../../assets/images/badges/scene-streak-silver.webp'),
    gold: require('../../assets/images/badges/scene-streak-gold.webp'),
    platinum: require('../../assets/images/badges/scene-streak-platinum.webp'),
  },
  highlights: {
    bronze: require('../../assets/images/badges/scene-highlights-bronze.webp'),
    silver: require('../../assets/images/badges/scene-highlights-silver.webp'),
    gold: require('../../assets/images/badges/scene-highlights-gold.webp'),
    platinum: require('../../assets/images/badges/scene-highlights-platinum.webp'),
  },
  bookmarks: {
    bronze: require('../../assets/images/badges/scene-bookmarks-bronze.webp'),
    silver: require('../../assets/images/badges/scene-bookmarks-silver.webp'),
    gold: require('../../assets/images/badges/scene-bookmarks-gold.webp'),
    platinum: require('../../assets/images/badges/scene-bookmarks-platinum.webp'),
  },
  notes: {
    bronze: require('../../assets/images/badges/scene-notes-bronze.webp'),
    silver: require('../../assets/images/badges/scene-notes-silver.webp'),
    gold: require('../../assets/images/badges/scene-notes-gold.webp'),
    platinum: require('../../assets/images/badges/scene-notes-platinum.webp'),
  },
  whole_bible: {
    bronze: require('../../assets/images/badges/scene-whole-bible-bronze.webp'),
    silver: require('../../assets/images/badges/scene-whole-bible-silver.webp'),
    gold: require('../../assets/images/badges/scene-whole-bible-gold.webp'),
    platinum: require('../../assets/images/badges/scene-whole-bible-platinum.webp'),
  },
  listener: {
    bronze: require('../../assets/images/badges/scene-listener-bronze.webp'),
    silver: require('../../assets/images/badges/scene-listener-silver.webp'),
    gold: require('../../assets/images/badges/scene-listener-gold.webp'),
    platinum: require('../../assets/images/badges/scene-listener-platinum.webp'),
  },
  word_study: {
    bronze: require('../../assets/images/badges/scene-word-study-bronze.webp'),
    silver: require('../../assets/images/badges/scene-word-study-silver.webp'),
    gold: require('../../assets/images/badges/scene-word-study-gold.webp'),
    platinum: require('../../assets/images/badges/scene-word-study-platinum.webp'),
  },
};

const blanks: Record<BadgeEmblemKind, number> = {
  plan_started: require('../../assets/images/badges/blank-plan-started.webp'),
  plan_completed: require('../../assets/images/badges/blank-plan-completed.webp'),
  streak: require('../../assets/images/badges/blank-streak.webp'),
  highlights: require('../../assets/images/badges/blank-highlights.webp'),
  bookmarks: require('../../assets/images/badges/blank-bookmarks.webp'),
  notes: require('../../assets/images/badges/blank-notes.webp'),
  whole_bible: require('../../assets/images/badges/blank-whole-bible.webp'),
  listener: require('../../assets/images/badges/blank-listener.webp'),
  word_study: require('../../assets/images/badges/blank-word-study.webp'),
};

const coins: Record<BadgeTier, number> = {
  bronze: require('../../assets/images/badges/coin-bronze.webp'),
  silver: require('../../assets/images/badges/coin-silver.webp'),
  gold: require('../../assets/images/badges/coin-gold.webp'),
  platinum: require('../../assets/images/badges/coin-platinum.webp'),
};

export const badgeScene = (kind: BadgeEmblemKind, tier: BadgeTier): number => scenes[kind][tier];
export const badgeBlank = (kind: BadgeEmblemKind): number => blanks[kind];
export const badgeCoin = (tier: BadgeTier): number => coins[tier];

/** How strongly the grey, not-earned badge shows: less on a dark surface, where grey glares */
export const BLANK_OPACITY = { dark: 0.42, light: 0.62 } as const;
