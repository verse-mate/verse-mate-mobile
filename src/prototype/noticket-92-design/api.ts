import { useQuery } from '@tanstack/react-query';
import { router, usePathname } from 'expo-router';
import { product } from '../product';

export type Person = {
  id: string;
  first_name: string;
  full_name: string;
  picture: string | null;
  host: boolean;
  you: boolean;
  finished_days: number[];
};

export type Group = { id: string; start_date: string; people: Person[] };

export type Comment = { id: string; person_id: string; text: string; created_at: string };

export type DayTalk = { question: string; from_devotional: boolean; comments: Comment[] };

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | undefined
  ) {
    super(code ?? `HTTP ${status}`);
  }
}

const base = () => product.apiBase(typeof location === 'undefined' ? '' : location.origin);

export function useApi<T>(path: string | null) {
  const screen = usePathname();
  return useQuery<T, ApiError>({
    queryKey: ['noticket-92-design', screen, path],
    enabled: path !== null,
    retry: false,
    staleTime: Number.POSITIVE_INFINITY,
    queryFn: async () => {
      const response = await fetch(`${base()}${path}`);
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new ApiError(response.status, body?.code);
      return body as T;
    },
  });
}

export const RUN_ID = 'run-hope';
export const GROUP_ID = 'group-hope';

export const useGroup = () => useApi<Group>(`/reading-plans/groups/${GROUP_ID}`);
export const useDayTalk = (day: number | null) =>
  useApi<DayTalk>(day === null ? null : `/reading-plans/groups/${GROUP_ID}/days/${day}/comments`);

export const go = (state: string) => router.push(`/noticket-92-design/${state}` as never);
