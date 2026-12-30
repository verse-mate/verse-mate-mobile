export type CoverStyle = 'ink' | 'graphite' | 'soft' | 'muted';

export type PlanCard = {
  slug: string;
  title: string;
  durationDays: number;
  coverStyle: CoverStyle;
};

export type PlanShelf = { slug: string; title: string; plans: PlanCard[] };

export type PlanCatalog = { languageCode: string; shelves: PlanShelf[] };

export type PlanSegment =
  | { position: 0; kind: 'devotional'; label: string }
  | {
      position: number;
      kind: 'passage';
      label: string;
      bookId: number;
      bookName: string;
      chapterStart: number;
      verseStart: number | null;
      chapterEnd: number;
      verseEnd: number | null;
    };

export type PlanDay = {
  dayNumber: number;
  title: string;
  devotional: { text: string; credit: string } | null;
  segments: PlanSegment[];
};

export type PlanDetail = PlanCard & {
  description: string;
  languageCode: string;
  publisherName: string;
  publisherUrl: string | null;
  days: PlanDay[];
};

export type RunSchedule =
  | { kind: 'on_track' }
  | { kind: 'behind'; count: number }
  | { kind: 'ahead'; count: number }
  | null;

export type RunSummary = PlanCard & {
  subscriptionId: string;
  status: 'active' | 'completed';
  startDate: string;
  /** The first day of a plan that has not begun; null once it has */
  startsOn: string | null;
  /** The people this plan is read with; null when it is read alone */
  groupId: string | null;
  dayDue: number;
  completedDays: number;
  progressPercent: number;
  schedule: RunSchedule;
  lastReadAt: string | null;
  completedAt: string | null;
};

export type PlanList = {
  active: RunSummary[];
  completed: RunSummary[];
  currentStreak: number;
};

export type RunDay = {
  dayNumber: number;
  date: string;
  title: string;
  complete: boolean;
  ticked: number[];
};

export type Run = Omit<RunSummary, 'lastReadAt'> & {
  endDate: string;
  today: string;
  /** The shared plan the host took the reader out of, until they are told once */
  removedFrom: string | null;
  missedDays: { dayNumber: number; date: string; title: string }[];
  days: RunDay[];
};

export type BadgeKind = 'plan_started' | 'plan_completed';

export type BadgeEarned = { kind: BadgeKind; level: number };

export type StartResult =
  | { kind: 'started'; run: Run; badgesEarned: BadgeEarned[] }
  | { kind: 'already-active'; subscriptionId: string };

export type SegmentChange = {
  subscriptionId: string;
  dayNumber: number;
  position: number;
  completed: boolean;
};

export type SegmentResult = {
  dayNumber: number;
  ticked: number[];
  dayComplete: boolean;
  dayCompleted: boolean;
  planCompleted: boolean;
  badgesEarned: BadgeEarned[];
};

export type Streak = {
  current: number;
  best: number;
  today: string;
  lastSeven: { date: string; read: boolean }[];
};

export type Badge = {
  kind: BadgeKind;
  count: number;
  level: number | null;
  nextLevel: number | null;
  remaining: number | null;
};
