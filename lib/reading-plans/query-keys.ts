import type { QueryClient } from '@tanstack/react-query';

import { featureKeys } from '@/lib/features/query-keys';

const ROOT = 'reading-plans';

type Account = string | null;

export const planKeys = {
  all: [ROOT] as const,
  catalog: (lang?: string) => [ROOT, 'catalog', lang ?? null] as const,
  search: (q: string, lang?: string) => [ROOT, 'search', q, lang ?? null] as const,
  plan: (slug: string, lang?: string) => [ROOT, 'plan', slug, lang ?? null] as const,
  me: [ROOT, 'me'] as const,
  lists: (account: Account, today: string) => [ROOT, 'me', account, 'list', today] as const,
  list: (account: Account, today: string, lang?: string) =>
    [ROOT, 'me', account, 'list', today, lang ?? null] as const,
  run: (account: Account, subscriptionId: string, today: string, lang?: string) =>
    [ROOT, 'me', account, 'run', subscriptionId, today, lang ?? null] as const,
  streak: (account: Account, today: string) => [ROOT, 'me', account, 'streak', today] as const,
  badges: (account: Account, today: string) => [ROOT, 'me', account, 'badges', today] as const,
};

export function forgetPlanCaches(queryClient: QueryClient | undefined): void {
  queryClient?.removeQueries({ queryKey: planKeys.me });
  queryClient?.removeQueries({ queryKey: featureKeys.all });
}
