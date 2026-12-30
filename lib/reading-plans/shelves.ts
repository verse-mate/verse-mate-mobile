import type { PlanShelf } from './types';

const FEATURED = 'featured';
const BY_THEME = 'by-theme';

const plansIn = (shelves: PlanShelf[], slug: string) =>
  shelves.find((shelf) => shelf.slug === slug)?.plans ?? [];

export const featuredOf = (shelves: PlanShelf[]) => plansIn(shelves, FEATURED);

export const topicsOf = (shelves: PlanShelf[]): PlanShelf[] =>
  plansIn(shelves, BY_THEME).map((plan) => ({
    slug: plan.slug,
    title: plan.title,
    plans: [plan],
  }));

export const rowsOf = (shelves: PlanShelf[]) =>
  shelves.filter(
    ({ slug, plans }) => slug !== FEATURED && slug !== BY_THEME && plans.length > 0
  );

export const planListOf = (shelves: PlanShelf[], slug: string): PlanShelf | undefined =>
  rowsOf(shelves).find((shelf) => shelf.slug === slug) ??
  topicsOf(shelves).find((topic) => topic.slug === slug && topic.plans.length > 1);
