import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import i18next from 'i18next';
import { HttpResponse, http } from 'msw';
import {
  mockRunId,
  resetMockReadingPlans,
  setMockReadingPlansAccount,
} from '@/__tests__/mocks/handlers/reading-plans.handlers';
import { server } from '@/__tests__/mocks/server';
import { analytics } from '@/lib/analytics/analytics';
import { AnalyticsEvent } from '@/lib/analytics/types';
import { PlanStoreError } from '@/lib/reading-plans/errors';
import type { PlanProgressStore } from '@/lib/reading-plans/progress-store';
import type { Run } from '@/lib/reading-plans/types';
import es from '@/locales/es.json';
import {
  canAddPlanReminder,
  clearPlanReminders,
  loadPlanReminder,
  nextQuarterHour,
  PLAN_REMINDER_TAP_TIMEOUT_MS,
  refreshPlanReminders,
  removePlanReminder,
  routeForPlanReminder,
  setPlanReminder,
  syncPlanReminder,
} from './plan-reminders';

type Request = {
  identifier: string;
  content: { title: string; body: string; data: Record<string, unknown> };
  trigger: { type: string; date: Date; channelId?: string };
};

const mockPending = new Map<string, Request>();
const mockPresented: { request: { identifier: string } }[] = [];

jest.mock('expo-notifications', () => ({
  SchedulableTriggerInputTypes: { DATE: 'date' },
  AndroidImportance: { DEFAULT: 3 },
  IosAuthorizationStatus: { AUTHORIZED: 2, PROVISIONAL: 3, EPHEMERAL: 4 },
  getPermissionsAsync: jest.fn(),
  setNotificationChannelAsync: jest.fn(),
  scheduleNotificationAsync: jest.fn(async (request: Request) => {
    mockPending.set(request.identifier, request);
    return request.identifier;
  }),
  getAllScheduledNotificationsAsync: jest.fn(async () => [...mockPending.values()]),
  cancelScheduledNotificationAsync: jest.fn(async (identifier: string) => {
    mockPending.delete(identifier);
  }),
  getPresentedNotificationsAsync: jest.fn(async () => [...mockPresented]),
  dismissNotificationAsync: jest.fn(async (identifier: string) => {
    const index = mockPresented.findIndex((n) => n.request.identifier === identifier);
    if (index >= 0) mockPresented.splice(index, 1);
  }),
}));

jest.mock('@/lib/analytics/analytics', () => ({
  analytics: { track: jest.fn() },
}));

const TITLE = 'The Gospels in 30 Days';
const SLUG = 'gospels-in-30-days';
const NOW = new Date(2026, 11, 8, 9, 0);
const AT_7_30 = { hour: 7, minute: 30 };

const iso = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

const dateOf = (start: string, offset: number) => {
  const [y, m, d] = start.split('-').map(Number);
  return iso(new Date(y, m - 1, d + offset));
};

function makeRun(
  subscriptionId: string,
  start: string,
  { complete = [], status = 'active', duration = 30 }: Partial<{ complete: number[]; status: Run['status']; duration: number }> = {}
): Run {
  return {
    slug: SLUG,
    title: TITLE,
    durationDays: duration,
    coverStyle: 'ink',
    subscriptionId,
    status,
    startDate: start,
    endDate: dateOf(start, duration - 1),
    today: iso(NOW),
    dayDue: 1,
    completedDays: complete.length,
    progressPercent: 0,
    schedule: null,
    completedAt: null,
    missedDays: [],
    days: Array.from({ length: duration }, (_, i) => ({
      dayNumber: i + 1,
      date: dateOf(start, i),
      title: `Day ${i + 1} reading`,
      complete: complete.includes(i + 1),
      ticked: [],
    })),
  };
}

const pending = () => [...mockPending.values()].sort((a, b) => a.trigger.date.getTime() - b.trigger.date.getTime());
const pendingFor = (id: string) => pending().filter((r) => r.content.data.subscriptionId === id);
const datesFor = (id: string) => pendingFor(id).map((r) => iso(r.trigger.date));

function fakeStore(runs: Run[]): PlanProgressStore {
  const byId = new Map(runs.map((run) => [run.subscriptionId, run]));
  return {
    async list() {
      const all = [...byId.values()];
      return {
        active: all.filter((r) => r.status === 'active').map(({ days, missedDays, endDate, today, ...r }) => ({ ...r, lastReadAt: null })),
        completed: all.filter((r) => r.status === 'completed').map(({ days, missedDays, endDate, today, ...r }) => ({ ...r, lastReadAt: null })),
        currentStreak: 0,
      };
    },
    async get(id) {
      const run = byId.get(id);
      if (!run) throw new PlanStoreError('run_stopped', 'Stopped');
      return run;
    },
    start: jest.fn(),
    setSegment: jest.fn(),
    catchUp: jest.fn(),
    stop: jest.fn(),
    streak: jest.fn(),
    badges: jest.fn(),
  };
}

const track = analytics.track as jest.Mock;

const API = 'http://localhost:4000/reading-plans';

const signedOutAnswers: [string, () => void][] = [
  ['the session guard refuses the token', () => setMockReadingPlansAccount(null)],
  [
    'the handler finds no signed-in user',
    () =>
      server.use(
        http.get(`${API}/me*`, () =>
          HttpResponse.json(
            { error: 'UNAUTHORIZED', message: 'Authentication required' },
            { status: 401 }
          )
        )
      ),
  ],
];

beforeEach(async () => {
  jest.clearAllMocks();
  mockPending.clear();
  mockPresented.length = 0;
  resetMockReadingPlans();
  await AsyncStorage.clear();
});

describe('the reminder window', () => {
  it('schedules one reminder on each of the next seven days, titled with the plan and the day due', async () => {
    const run = makeRun('run-1', '2026-12-06');

    expect(await setPlanReminder(run, AT_7_30, NOW)).toBe('on');

    const reminders = pendingFor('run-1');
    expect(reminders.map((r) => iso(r.trigger.date))).toEqual([
      '2026-12-09',
      '2026-12-10',
      '2026-12-11',
      '2026-12-12',
      '2026-12-13',
      '2026-12-14',
      '2026-12-15',
    ]);
    expect(reminders[0].content).toEqual({
      title: TITLE,
      body: 'Day 4 reading',
      data: { subscriptionId: 'run-1', slug: SLUG },
    });
    expect(reminders[0].trigger).toEqual({
      type: 'date',
      date: new Date(2026, 11, 9, 7, 30),
      channelId: 'plan-reminders',
    });
  });

  it('includes today when the chosen time is still ahead', async () => {
    await setPlanReminder(makeRun('run-1', '2026-12-06'), { hour: 21, minute: 0 }, NOW);

    expect(datesFor('run-1')[0]).toBe('2026-12-08');
    expect(datesFor('run-1')).toHaveLength(7);
    expect(pendingFor('run-1')[0].content.body).toBe('Day 3 reading');
  });

  it('skips dates whose day is complete, without adding a later date in their place', async () => {
    const run = makeRun('run-1', '2026-12-06', { complete: [4, 5] });

    await setPlanReminder(run, AT_7_30, NOW);

    expect(datesFor('run-1')).toEqual([
      '2026-12-11',
      '2026-12-12',
      '2026-12-13',
      '2026-12-14',
      '2026-12-15',
    ]);
  });

  it('sends none after the plan’s last date', async () => {
    await setPlanReminder(makeRun('run-1', '2026-11-12'), AT_7_30, NOW);

    expect(datesFor('run-1')).toEqual(['2026-12-09', '2026-12-10', '2026-12-11']);
  });

  it('names the day due under the new dates after Catch Me Up', async () => {
    await setPlanReminder(makeRun('run-1', '2026-12-06'), AT_7_30, NOW);

    await syncPlanReminder(makeRun('run-1', '2026-12-07'), NOW);

    expect(datesFor('run-1')).toHaveLength(7);
    expect(pendingFor('run-1')[0].content.body).toBe('Day 3 reading');
  });

  it('allows eight plans, 56 reminders, and refuses a ninth', async () => {
    for (let i = 1; i <= 8; i++) {
      expect(await setPlanReminder(makeRun(`run-${i}`, '2026-12-06'), AT_7_30, NOW)).toBe('on');
    }

    expect(pending()).toHaveLength(56);
    expect(await canAddPlanReminder('run-9')).toBe(false);
    expect(await setPlanReminder(makeRun('run-9', '2026-12-06'), AT_7_30, NOW)).toBe('limit');
    expect(pendingFor('run-9')).toHaveLength(0);
    expect(await canAddPlanReminder('run-1')).toBe(true);

    await removePlanReminder('run-3');
    expect(await canAddPlanReminder('run-9')).toBe(true);
  });

  it('leaves the verse-of-the-day notification alone', async () => {
    mockPending.set('verse-of-the-day', {
      identifier: 'verse-of-the-day',
      content: { title: 'Verse', body: 'John 3:16', data: {} },
      trigger: { type: 'date', date: NOW },
    });
    await setPlanReminder(makeRun('run-1', '2026-12-06'), AT_7_30, NOW);
    await setPlanReminder(makeRun('run-2', '2026-12-06'), AT_7_30, NOW);

    await removePlanReminder('run-1');
    expect(pendingFor('run-1')).toHaveLength(0);
    expect(pendingFor('run-2')).toHaveLength(7);

    await clearPlanReminders();
    expect(pending().map((r) => r.identifier)).toEqual(['verse-of-the-day']);
    expect(await loadPlanReminder('run-2')).toBeNull();
  });
});

describe('changes made at the same time', () => {
  it('removes a reminder turned off while it was still being turned on', async () => {
    const on = setPlanReminder(makeRun('run-1', '2026-12-06'), AT_7_30, NOW);
    const off = removePlanReminder('run-1');
    await Promise.all([on, off]);

    expect(pendingFor('run-1')).toHaveLength(0);
    expect(await loadPlanReminder('run-1')).toBeNull();
  });

  it('keeps both reminders turned on for two plans at once', async () => {
    (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue({ granted: true });
    await Promise.all([
      setPlanReminder(makeRun('run-1', '2026-12-06'), AT_7_30, NOW),
      setPlanReminder(makeRun('run-2', '2026-12-06'), AT_7_30, NOW),
    ]);

    expect(await loadPlanReminder('run-1')).toEqual(AT_7_30);
    expect(await loadPlanReminder('run-2')).toEqual(AT_7_30);
  });
});

describe('signing out', () => {
  it('takes delivered plan reminders out of the notification list, leaving others', async () => {
    mockPresented.push(
      { request: { identifier: 'plan-reminder:run-1:2026-12-08' } },
      { request: { identifier: 'verse-of-the-day' } }
    );

    await clearPlanReminders();

    expect(mockPresented.map((n) => n.request.identifier)).toEqual(['verse-of-the-day']);
  });
});

describe('keeping the window current', () => {
  it('ends seven days after the app was last opened, and resumes from the next opening', async () => {
    const run = makeRun('run-1', '2026-12-06');
    await setPlanReminder(run, AT_7_30, NOW);
    expect(datesFor('run-1').at(-1)).toBe('2026-12-15');

    await refreshPlanReminders({ store: fakeStore([run]), now: new Date(2026, 11, 18, 9, 0) });

    expect(datesFor('run-1')).toEqual([
      '2026-12-19',
      '2026-12-20',
      '2026-12-21',
      '2026-12-22',
      '2026-12-23',
      '2026-12-24',
      '2026-12-25',
    ]);
  });

  describe('in the language of the app', () => {
    const inEnglish = makeRun('run-1', '2026-12-06');
    const inSpanish = {
      ...inEnglish,
      title: 'Los Evangelios en 30 días',
      days: inEnglish.days.map((day) => ({ ...day, title: `Lectura del día ${day.dayNumber}` })),
    };
    const store = {
      ...fakeStore([inEnglish]),
      get: async (_id: string, _today: string, lang?: string) => (lang === 'es' ? inSpanish : inEnglish),
    };
    const next = () => pendingFor('run-1')[0];

    beforeAll(() => {
      i18next.addResourceBundle('es', 'translation', es);
    });
    beforeEach(() => setPlanReminder(inEnglish, AT_7_30, NOW));
    afterEach(async () => void (await i18next.changeLanguage('en')));

    it('renames the reminders once the language changed, at the same time of day', async () => {
      await i18next.changeLanguage('es');
      await refreshPlanReminders({ store, now: NOW });

      expect(next().content).toMatchObject({ title: 'Los Evangelios en 30 días', body: 'Lectura del día 4' });
      expect(next().trigger.date).toEqual(new Date(2026, 11, 9, 7, 30));
    });

    it('takes the new words when the plan is published in the language after the reminder was set', async () => {
      await i18next.changeLanguage('es');
      await refreshPlanReminders({ store: fakeStore([inEnglish]), now: NOW });
      expect(next().content.title).toBe(TITLE);

      await refreshPlanReminders({ store, now: NOW });

      expect(next().content.title).toBe('Los Evangelios en 30 días');
      expect(next().trigger.date).toEqual(new Date(2026, 11, 9, 7, 30));
    });

    it('keeps the earlier words while there is no connection', async () => {
      await i18next.changeLanguage('es');
      const offline = { ...store, list: () => Promise.reject(new TypeError('Network request failed')) };
      await refreshPlanReminders({ store: offline, now: NOW });

      expect(next().content).toMatchObject({ title: TITLE, body: 'Day 4 reading' });
    });

    it('does not put back the old words when the language changed while a tapped reminder was opening', async () => {
      const slow = {
        ...store,
        get: async (...asked: [string, string, string?]) => {
          const run = await store.get(...asked);
          await i18next.changeLanguage('es');
          await refreshPlanReminders({ store, now: NOW });
          return run;
        },
      };
      await routeForPlanReminder({ subscriptionId: 'run-1', slug: SLUG }, { store: slow, now: NOW });

      expect(next().content.title).toBe('Los Evangelios en 30 días');
    });
  });

  it('drops a day completed on another phone once the app opens', async () => {
    await setPlanReminder(makeRun('run-1', '2026-12-06'), AT_7_30, NOW);

    await refreshPlanReminders({ store: fakeStore([makeRun('run-1', '2026-12-06', { complete: [4] })]), now: NOW });

    expect(datesFor('run-1')[0]).toBe('2026-12-10');
  });

  it('removes the reminder of a plan stopped elsewhere, freeing its slot', async () => {
    const runs = Array.from({ length: 8 }, (_, i) => makeRun(`run-${i + 1}`, '2026-12-06'));
    for (const run of runs) await setPlanReminder(run, AT_7_30, NOW);

    await refreshPlanReminders({ store: fakeStore(runs.slice(1)), now: NOW });

    expect(pendingFor('run-1')).toHaveLength(0);
    expect(await loadPlanReminder('run-1')).toBeNull();
    expect(await canAddPlanReminder('run-9')).toBe(true);
  });

  it('removes the reminder of a plan completed on this device', async () => {
    await setPlanReminder(makeRun('run-1', '2026-12-06'), AT_7_30, NOW);

    await syncPlanReminder(makeRun('run-1', '2026-12-06', { status: 'completed' }), NOW);

    expect(pendingFor('run-1')).toHaveLength(0);
    expect(await loadPlanReminder('run-1')).toBeNull();
  });

  it.each(signedOutAnswers)('cancels every plan reminder when %s', async (_why, signOut) => {
    await setPlanReminder(makeRun('run-1', '2026-12-06'), AT_7_30, NOW);
    signOut();

    await refreshPlanReminders({ now: NOW });

    expect(pending()).toHaveLength(0);
    expect(await loadPlanReminder('run-1')).toBeNull();
  });
});

describe('the setting on this device', () => {
  it('shows as off, and is removed, once notifications were turned off in the system settings', async () => {
    await setPlanReminder(makeRun('run-1', '2026-12-06'), AT_7_30, NOW);
    (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue({ granted: false, ios: { status: 1 } });

    expect(await loadPlanReminder('run-1')).toBe('permission-off');
    expect(pendingFor('run-1')).toHaveLength(0);
    expect(await canAddPlanReminder('run-1')).toBe(true);
  });

  it('reads back the chosen time while notifications are allowed', async () => {
    await setPlanReminder(makeRun('run-1', '2026-12-06'), AT_7_30, NOW);
    (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue({ granted: true });

    expect(await loadPlanReminder('run-1')).toEqual(AT_7_30);
  });

  it.each([
    [new Date(2026, 11, 8, 7, 52), { hour: 8, minute: 0 }],
    [new Date(2026, 11, 8, 7, 45), { hour: 7, minute: 45 }],
    [new Date(2026, 11, 8, 7, 31), { hour: 7, minute: 45 }],
    [new Date(2026, 11, 8, 23, 53), { hour: 0, minute: 0 }],
  ])('starts at the next quarter hour from %s', (now, expected) => {
    expect(nextQuarterHour(now)).toEqual(expected);
  });
});

describe('a tap on a reminder', () => {
  const opened = () => track.mock.calls.filter(([event]) => event === AnalyticsEvent.READING_PLAN_REMINDER_OPENED);

  it('opens the plan’s day screen and records the open once', async () => {
    const run = makeRun('run-1', '2026-12-06');
    await setPlanReminder(run, AT_7_30, NOW);

    const route = await routeForPlanReminder({ subscriptionId: 'run-1', slug: SLUG }, { store: fakeStore([run]), now: NOW });

    expect(route).toBe('/plans/run/run-1');
    expect(opened()).toEqual([[AnalyticsEvent.READING_PLAN_REMINDER_OPENED, { slug: SLUG }]]);
  });

  it('opens My Plans with the message for a plan stopped on another phone, and schedules no more', async () => {
    await setPlanReminder(makeRun('run-1', '2026-12-06'), AT_7_30, NOW);

    const route = await routeForPlanReminder({ subscriptionId: 'run-1', slug: SLUG }, { store: fakeStore([]), now: NOW });

    expect(route).toBe('/plans?notice=no-longer-followed');
    expect(pendingFor('run-1')).toHaveLength(0);
    expect(await loadPlanReminder('run-1')).toBeNull();
  });

  it('opens My Plans with the message for a run this account does not have, and drops its reminder', async () => {
    const unknown = mockRunId(99);
    await setPlanReminder(makeRun(unknown, '2026-12-06'), AT_7_30, NOW);

    const route = await routeForPlanReminder({ subscriptionId: unknown, slug: SLUG }, { now: NOW });

    expect(route).toBe('/plans?notice=no-longer-followed');
    expect(pendingFor(unknown)).toHaveLength(0);
    expect(await loadPlanReminder(unknown)).toBeNull();
  });

  it('opens the plan’s day screen when the server does not answer in time', async () => {
    jest.useFakeTimers();
    try {
      const store = { ...fakeStore([]), get: () => new Promise<Run>(() => {}) };
      const route = routeForPlanReminder({ subscriptionId: 'run-1', slug: SLUG }, { store, now: NOW });
      await jest.advanceTimersByTimeAsync(PLAN_REMINDER_TAP_TIMEOUT_MS);

      expect(await route).toBe('/plans/run/run-1');
    } finally {
      jest.useRealTimers();
    }
  });

  it('opens a completed plan’s read-only page and drops its reminder', async () => {
    await setPlanReminder(makeRun('run-1', '2026-12-06'), AT_7_30, NOW);
    const done = makeRun('run-1', '2026-12-06', { status: 'completed' });

    const route = await routeForPlanReminder({ subscriptionId: 'run-1', slug: SLUG }, { store: fakeStore([done]), now: NOW });

    expect(route).toBe('/plans/run/run-1');
    expect(await loadPlanReminder('run-1')).toBeNull();
  });

  it.each(signedOutAnswers)('opens Reading Plans to sign in when %s, cancelling every reminder', async (_why, signOut) => {
    await setPlanReminder(makeRun('run-1', '2026-12-06'), AT_7_30, NOW);
    await setPlanReminder(makeRun('run-2', '2026-12-06'), AT_7_30, NOW);
    signOut();

    const route = await routeForPlanReminder({ subscriptionId: 'run-1', slug: SLUG }, { now: NOW });

    expect(route).toBe('/plans?tab=my');
    expect(pending()).toHaveLength(0);
    expect(await loadPlanReminder('run-2')).toBeNull();
  });
});
