import type { QueryClient } from '@tanstack/react-query';

import { featureKeys } from '@/lib/features/query-keys';

const ROOT = 'reading-plans';

type Account = string | null;

export const planKeys = {
  all: [ROOT] as const,
  catalog: (lang?: string) => [ROOT, 'catalog', lang ?? null] as const,
  search: (q: string, lang?: string) => [ROOT, 'search', q, lang ?? null] as const,
  plan: (slug: string) => [ROOT, 'plan', slug] as const,
  invitation: (code: string) => [ROOT, 'invitation', code] as const,
  me: [ROOT, 'me'] as const,
  list: (account: Account, today: string) => [ROOT, 'me', account, 'list', today] as const,
  run: (account: Account, subscriptionId: string, today: string) =>
    [ROOT, 'me', account, 'run', subscriptionId, today] as const,
  group: (account: Account, groupId: string, today: string) =>
    [ROOT, 'me', account, 'group', groupId, today] as const,
  isGroup: (queryKey: readonly unknown[]) => queryKey.includes('group'),
  talk: (account: Account, groupId: string, day: number) =>
    [ROOT, 'me', account, 'talk', groupId, day] as const,
  streak: (account: Account, today: string) => [ROOT, 'me', account, 'streak', today] as const,
  badges: (account: Account, today: string) => [ROOT, 'me', account, 'badges', today] as const,
};

export function forgetPlanCaches(queryClient: QueryClient | undefined): void {
  queryClient?.removeQueries({ queryKey: planKeys.me });
  queryClient?.removeQueries({ queryKey: featureKeys.all });
}
