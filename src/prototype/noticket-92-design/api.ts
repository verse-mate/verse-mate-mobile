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
  hidden: boolean;
  joined_on: string;
  finished_days: number[];
};

export type Group = { id: string; start_date: string; people: Person[] };

export type CommentStatus = 'published' | 'checking' | 'refused' | 'not-sent' | 'removed';

export type Comment = {
  id: string;
  person: Pick<Person, 'id' | 'first_name' | 'full_name' | 'picture' | 'you' | 'hidden'>;
  text: string;
  created_at: string;
  status: CommentStatus;
};

export type DayTalk = {
  day: number;
  day_title: string;
  today: string;
  question: string;
  comments: Comment[];
};

export type Invitation = {
  standing: 'open' | 'already-reading' | 'in-another' | 'full';
  host: { first_name: string; hidden: boolean };
  plan: { slug: string; title: string; duration_days: number };
  start_date: string;
  today: string;
  day_due: number;
  people_count: number;
};

export type Blocked = { people: Omit<Person, 'joined_on' | 'finished_days'>[] };

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | undefined
  ) {
    super(code ?? `HTTP ${status}`);
  }
}

const base = () => product.apiBase(typeof location === 'undefined' ? '' : location.origin);

function useApi<T>(path: string | null) {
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
const GROUP = '/reading-plans/groups/group-hope';

export const useGroup = () => useApi<Group | null>(GROUP);
export const useDayTalk = (day: number | null) =>
  useApi<DayTalk | null>(day === null ? null : `${GROUP}/days/${day}/comments`);
export const useInvitation = () => useApi<Invitation>('/reading-plans/invitations/code');
export const useBlocked = () => useApi<Blocked>('/user/blocked-people');

export const go = (state: string) => router.push(`/noticket-92-design/${state}` as never);
export const opens = (state: string) => () => go(state);
