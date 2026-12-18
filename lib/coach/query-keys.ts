import type { QueryClient } from '@tanstack/react-query';

const ROOT = 'coach-me';

export const coachMeKey = (account: string | undefined) => [ROOT, account ?? null] as const;

export function forgetCoachCaches(queryClient: QueryClient | undefined): void {
  queryClient?.removeQueries({ queryKey: [ROOT] });
}
