import { useQuery } from '@tanstack/react-query';
import { router, usePathname } from 'expo-router';
import { product } from '../product';

export type CoverStyle = 'ink' | 'graphite' | 'soft' | 'muted';

export type PlanCard = { slug: string; title: string; duration: number; cover_style: CoverStyle };
export type Shelf = { id: string; title: string; plans: PlanCard[] };
export type Catalog = { shelves: Shelf[] };
export type SearchResult = { query: string; plans: PlanCard[] };

export type Segment = {
  position: number;
  kind: 'devotional' | 'passage';
  label: string;
  ticked?: boolean;
};
export type PlanDay = {
  number: number;
  title: string;
  has_devotional: boolean;
  segments: Segment[];
};
export type PlanDetail = PlanCard & { description: string; credit: string | null; days: PlanDay[] };

export type RunSummary = PlanCard & {
  id: string;
  day_due: number;
  progress_percent: number;
  started_on: string;
  completed_on: string | null;
};
export type Me = { active: RunSummary[]; completed: RunSummary[]; streak: { current: number } };

export type RunStatus =
  | { kind: 'on_track' }
  | { kind: 'behind'; count: number }
  | { kind: 'ahead'; count: number };
export type RunDay = {
  number: number;
  date: string;
  title: string;
  complete: boolean;
  segments: Segment[];
};
export type RunDetail = PlanCard & {
  id: string;
  start_date: string;
  end_date: string;
  today: string;
  day_due: number;
  progress_percent: number;
  completed_days: number;
  status: RunStatus;
  missed_days: { number: number; date: string; title: string }[];
  days: RunDay[];
};

export type Streak = {
  current: number;
  best: number;
  last_seven: { date: string; read: boolean }[];
  today: string;
};
export type Badge = {
  kind: 'plan_started' | 'plan_completed';
  count: number;
  level: number | null;
  next_level: number | null;
};
export type Badges = { badges: Badge[] };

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
    queryKey: ['noticket-54', screen, path],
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

export const isWrongDate = (error: ApiError | null) => error?.code === 'date_out_of_range';

export const stateRoute = (state: string) => `/noticket-54/${state}`;

export const go = (state: string) => router.push(stateRoute(state) as never);

export type Devotional = Segment & { heading: string; body: string[]; prayer?: string };
