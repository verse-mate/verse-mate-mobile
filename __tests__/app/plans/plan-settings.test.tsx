import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { HttpResponse, http } from 'msw';
import type { ReactNode } from 'react';
import { AppState, Dimensions, Linking, StyleSheet } from 'react-native';
import PlanSettingsScreen from '@/app/plans/run/[subscriptionId]/settings';
import { PlanProgressProvider } from '@/hooks/reading-plans/use-plan-progress';
import { analytics } from '@/lib/analytics/analytics';
import { AnalyticsEvent } from '@/lib/analytics/types';
import { exactAlarmsAllowed, openExactAlarmSettings } from '@/modules/exact-alarms';
import { mockRunId, resetMockReadingPlans } from '../../mocks/handlers/reading-plans.handlers';
import { server } from '../../mocks/server';

const BASE = 'http://localhost:4000/reading-plans';
const TODAY = '2026-12-08';
const SLUG = 'gospels-in-30-days';
const RUN = mockRunId(1);

let mockParams: Record<string, string | undefined> = {};
let mockPickedTime = new Date(2026, 11, 8, 7, 30);

jest.mock('expo-router', () => ({
  useIsFocused: () => true,
  useFocusEffect: jest.fn(),
  router: {
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
    setParams: jest.fn(),
    dismissTo: jest.fn(),
    canGoBack: jest.fn(() => true),
  },
  useLocalSearchParams: () => mockParams,
}));

jest.mock('@/lib/analytics/analytics', () => ({
  analytics: { track: jest.fn() },
}));

jest.mock('expo-notifications', () => ({
  SchedulableTriggerInputTypes: { DATE: 'date' },
  AndroidImportance: { DEFAULT: 3 },
  IosAuthorizationStatus: { AUTHORIZED: 2, PROVISIONAL: 3, EPHEMERAL: 4 },
  getPermissionsAsync: jest.fn(async () => ({ granted: true })),
  requestPermissionsAsync: jest.fn(async () => ({ granted: true })),
  setNotificationChannelAsync: jest.fn(),
  scheduleNotificationAsync: jest.fn(async () => 'id'),
  getAllScheduledNotificationsAsync: jest.fn(async () => []),
  cancelScheduledNotificationAsync: jest.fn(),
}));

jest.mock('@/modules/exact-alarms', () => ({
  exactAlarmsAllowed: jest.fn(() => true),
  openExactAlarmSettings: jest.fn(),
}));

jest.mock('@react-native-community/datetimepicker', () => {
  const { Pressable: Press } = jest.requireActual('react-native');
  const { createElement } = jest.requireActual('react');
  return {
    __esModule: true,
    default: ({ onChange }: { onChange: (event: { type: string }, date: Date) => void }) =>
      createElement(Press, {
        testID: 'reminder-time-picker',
        onPress: () => onChange({ type: 'set' }, mockPickedTime),
      }),
    DateTimePickerAndroid: { open: jest.fn() },
  };
});

jest.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'reader' }, isAuthenticated: true }),
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

const track = analytics.track as jest.Mock;
const eventsNamed = (name: AnalyticsEvent) => track.mock.calls.filter(([event]) => event === name);

async function startRun(startDate: string) {
  await fetch(`${BASE}/me`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ slug: SLUG, today: startDate }),
  });
}

async function tick(dayNumber: number) {
  await fetch(`${BASE}/me/${RUN}/progress`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ day_number: dayNumber, position: 1, completed: true, today: TODAY }),
  });
}

let client: QueryClient;

function renderScreen() {
  client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <PlanProgressProvider today={() => TODAY}>{children}</PlanProgressProvider>
    </QueryClientProvider>
  );
  return render(<PlanSettingsScreen />, { wrapper: Wrapper });
}

beforeEach(async () => {
  jest.clearAllMocks();
  (exactAlarmsAllowed as jest.Mock).mockReturnValue(true);
  await AsyncStorage.clear();
  resetMockReadingPlans();
  mockParams = { subscriptionId: RUN };
  mockPickedTime = new Date(2026, 11, 8, 7, 30);
});

describe('plan settings', () => {
  const window = Dimensions.get('window');
  afterEach(() => act(() => Dimensions.set({ window })));

  it('shows the dates, the day and the share of the plan read', async () => {
    await startRun('2026-12-06');
    await tick(2);
    await tick(3);
    renderScreen();

    expect(await screen.findByText('Sun, Dec 6, 2026')).toBeTruthy();
    expect(screen.getByText('Mon, Jan 4, 2027')).toBeTruthy();
    expect(screen.getByText('Day 3 of 30 · 7% read')).toBeTruthy();
    expect(screen.getByText('2 of 30 days finished')).toBeTruthy();
  });

  it('puts the name and the dates whole under their labels at large text, beside them at normal text', async () => {
    const placeOf = (words: string) => {
      const value = screen.getByText(words);
      expect(value.props.numberOfLines).toBeUndefined();
      let row = value.parent;
      while (row && !StyleSheet.flatten(row.props.style)?.flexDirection) row = row.parent;
      return StyleSheet.flatten(row?.props.style).flexDirection;
    };
    Dimensions.set({ window: { ...window, fontScale: 1 } });
    await startRun('2026-12-06');
    renderScreen();
    await screen.findByText('The Gospels in 30 Days');
    expect(placeOf('Sun, Dec 6, 2026')).toBe('row');

    act(() => Dimensions.set({ window: { ...window, fontScale: 3.1 } }));
    for (const words of ['The Gospels in 30 Days', 'Sun, Dec 6, 2026', 'Mon, Jan 4, 2027']) {
      expect(placeOf(words)).toBe('column');
    }
  });

  it('says nothing of the schedule to a reader who is behind, and On track to one who is not', async () => {
    await startRun('2026-12-04');
    renderScreen();
    expect(await screen.findByText('0 of 30 days finished')).toBeTruthy();
    expect(screen.queryByTestId('plan-status')).toBeNull();
    screen.unmount();

    resetMockReadingPlans();
    await startRun(TODAY);
    renderScreen();
    expect(within(await screen.findByTestId('plan-status')).getByText('On track')).toBeTruthy();
  });

  it('stops the plan once confirmed, records it once and leaves for My Plans', async () => {
    await startRun('2026-12-06');
    renderScreen();

    fireEvent.press(await screen.findByTestId('plan-stop'));
    expect(
      screen.getByText(
        'Your progress in The Gospels in 30 Days will be lost, and its reminder turned off. Your badges and streak stay.'
      )
    ).toBeTruthy();
    const runReads: string[] = [];
    server.events.on('request:start', ({ request }) => {
      if (request.method === 'GET' && new URL(request.url).pathname.endsWith(RUN)) {
        runReads.push(request.url);
      }
    });
    fireEvent.press(screen.getByText('Stop plan'));

    await waitFor(() => expect(router.dismissTo).toHaveBeenCalledWith('/plans'));
    await new Promise((resolve) => setTimeout(resolve, 50));
    server.events.removeAllListeners();
    expect(runReads).toEqual([]);
    expect(router.replace).not.toHaveBeenCalled();
    expect(eventsNamed(AnalyticsEvent.READING_PLAN_STOPPED)).toEqual([
      [AnalyticsEvent.READING_PLAN_STOPPED, { slug: SLUG, day: 3 }],
    ]);
    const list = await (await fetch(`${BASE}/me?today=${TODAY}`)).json();
    expect(list.active).toHaveLength(0);
  });

  it('keeps the plan when Keep reading is chosen', async () => {
    await startRun('2026-12-06');
    renderScreen();

    fireEvent.press(await screen.findByTestId('plan-stop'));
    fireEvent.press(screen.getByText('Keep reading'));

    const list = await (await fetch(`${BASE}/me?today=${TODAY}`)).json();
    expect(list.active).toHaveLength(1);
    expect(eventsNamed(AnalyticsEvent.READING_PLAN_STOPPED)).toHaveLength(0);
  });

  it('opens the stop confirmation when sent from the day menu', async () => {
    await startRun('2026-12-06');
    mockParams = { subscriptionId: RUN, stop: '1' };
    renderScreen();

    expect(await screen.findByText('Stop this plan?')).toBeTruthy();
  });

  it('says a failed stop left the plan in My Plans', async () => {
    await startRun('2026-12-06');
    server.use(
      http.delete(`${BASE}/me/:id`, () =>
        HttpResponse.json({ error: 'INTERNAL', message: 'boom' }, { status: 500 })
      )
    );
    renderScreen();

    fireEvent.press(await screen.findByTestId('plan-stop'));
    fireEvent.press(screen.getByText('Stop plan'));

    expect(
      await screen.findByText("Couldn't stop the plan. It's still in My Plans, so try again.")
    ).toBeTruthy();
    expect(router.dismissTo).not.toHaveBeenCalled();
    expect(eventsNamed(AnalyticsEvent.READING_PLAN_STOPPED)).toHaveLength(0);
  });
});

describe('plan settings, the reminder', () => {
  const reminderSwitch = () => screen.getByRole('switch', { name: 'Daily reminder' });
  const isOn = () => reminderSwitch().props.accessibilityState?.checked === true;
  const permission = Notifications.requestPermissionsAsync as jest.Mock;
  const current = Notifications.getPermissionsAsync as jest.Mock;

  async function savedReminders(ids: string[]) {
    const settings = Object.fromEntries(ids.map((id) => [id, { hour: 7, minute: 30 }]));
    await AsyncStorage.setItem('plan-reminders:settings', JSON.stringify(settings));
  }

  it('is off on a phone where it was never set', async () => {
    await startRun('2026-12-06');
    renderScreen();

    await screen.findByText('Daily reminder');
    expect(isOn()).toBe(false);
    expect(screen.queryByText('Time')).toBeNull();
  });

  it('turns on with notifications allowed, takes the picked time, and records it once', async () => {
    await startRun('2026-12-06');
    renderScreen();

    fireEvent.press(await screen.findByRole('switch', { name: 'Daily reminder' }));

    await waitFor(() => expect(isOn()).toBe(true));
    expect(
      screen.getByText('Reminders keep coming while you open the app at least once a week.')
    ).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: /^Reminder time, / }));
    fireEvent.press(screen.getByTestId('reminder-time-picker'));
    expect(await screen.findByText(/^7:30\sAM$/)).toBeTruthy();
    expect(JSON.parse((await AsyncStorage.getItem('plan-reminders:settings')) ?? '{}')).toEqual({
      [RUN]: { hour: 7, minute: 30 },
    });
    expect(eventsNamed(AnalyticsEvent.READING_PLAN_REMINDER_SET)).toEqual([
      [AnalyticsEvent.READING_PLAN_REMINDER_SET, { slug: SLUG, enabled: true }],
    ]);
  });

  async function openTimePicker() {
    await startRun('2026-12-06');
    renderScreen();
    fireEvent.press(await screen.findByRole('switch', { name: 'Daily reminder' }));
    await waitFor(() => expect(isOn()).toBe(true));
    fireEvent.press(screen.getByRole('button', { name: /^Reminder time, / }));
    fireEvent.press(screen.getByTestId('reminder-time-picker'));
    await screen.findByText(/^7:30\sAM$/);
    await waitFor(async () =>
      expect(JSON.parse((await AsyncStorage.getItem('plan-reminders:settings')) ?? '{}')).toEqual({
        [RUN]: { hour: 7, minute: 30 },
      })
    );
  }

  const scheduledHours = () =>
    (Notifications.scheduleNotificationAsync as jest.Mock).mock.calls.map(
      ([request]) => `${request.trigger.date.getHours()}:${request.trigger.date.getMinutes()}`
    );

  it('saves only the last time while the wheel keeps turning', async () => {
    await openTimePicker();
    const schedule = Notifications.scheduleNotificationAsync as jest.Mock;
    schedule.mockClear();

    for (const minute of [0, 15, 30, 45]) {
      mockPickedTime = new Date(2026, 11, 8, 8, minute);
      fireEvent.press(screen.getByTestId('reminder-time-picker'));
    }

    expect(await screen.findByText(/^8:45\sAM$/)).toBeTruthy();
    await waitFor(async () =>
      expect(JSON.parse((await AsyncStorage.getItem('plan-reminders:settings')) ?? '{}')).toEqual({
        [RUN]: { hour: 8, minute: 45 },
      })
    );
    const hours = scheduledHours();
    expect(hours.at(-1)).toBe('8:45');
    expect(new Set(hours).size).toBeLessThanOrEqual(2);
  });

  it('puts the time back and says so when the new time cannot be saved', async () => {
    await openTimePicker();
    (Notifications.scheduleNotificationAsync as jest.Mock).mockRejectedValueOnce(
      new Error('scheduling refused')
    );

    mockPickedTime = new Date(2026, 11, 8, 9, 0);
    fireEvent.press(screen.getByTestId('reminder-time-picker'));

    expect(
      await screen.findByText(
        'Couldn’t save the new time, so the reminder stays at 7:30 AM. Try again.'
      )
    ).toBeTruthy();
    expect(screen.getAllByText(/^7:30\sAM$/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/^9:00\sAM$/)).toBeNull();
    expect(JSON.parse((await AsyncStorage.getItem('plan-reminders:settings')) ?? '{}')).toEqual({
      [RUN]: { hour: 7, minute: 30 },
    });
  });

  it('turns off and records it once', async () => {
    await startRun('2026-12-06');
    await savedReminders([RUN]);
    renderScreen();

    await waitFor(() => expect(isOn()).toBe(true));
    fireEvent.press(reminderSwitch());

    await waitFor(() => expect(isOn()).toBe(false));
    expect(eventsNamed(AnalyticsEvent.READING_PLAN_REMINDER_SET)).toEqual([
      [AnalyticsEvent.READING_PLAN_REMINDER_SET, { slug: SLUG, enabled: false }],
    ]);
  });

  it('stays off when notifications are refused, with the message and Open Settings, recorded once', async () => {
    permission.mockResolvedValueOnce({ granted: false, ios: { status: 1 } });
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
    await startRun('2026-12-06');
    renderScreen();

    fireEvent.press(await screen.findByRole('switch', { name: 'Daily reminder' }));

    expect(
      await screen.findByText(
        'Notifications are off for VerseMate, so reminders can’t be sent. Turn them on in your phone’s settings.'
      )
    ).toBeTruthy();
    expect(isOn()).toBe(false);
    fireEvent.press(screen.getByText('Open Settings'));
    expect(openSettings).toHaveBeenCalledTimes(1);
    expect(eventsNamed(AnalyticsEvent.READING_PLAN_REMINDER_PERMISSION_DENIED)).toEqual([
      [AnalyticsEvent.READING_PLAN_REMINDER_PERMISSION_DENIED, {}],
    ]);
    expect(eventsNamed(AnalyticsEvent.READING_PLAN_REMINDER_SET)).toHaveLength(0);
  });

  it('shows the reminder off with the message once notifications were turned off later', async () => {
    current.mockResolvedValueOnce({ granted: false, ios: { status: 1 } });
    await startRun('2026-12-06');
    await savedReminders([RUN]);
    renderScreen();

    expect(
      await screen.findByText(
        'Notifications are off for VerseMate, so reminders can’t be sent. Turn them on in your phone’s settings.'
      )
    ).toBeTruthy();
    expect(isOn()).toBe(false);
  });

  const allowed = exactAlarmsAllowed as jest.Mock;
  const alarmsLine =
    'Allow Alarms & reminders for VerseMate so reminders arrive on time, not up to an hour late.';

  it('asks for Alarms & reminders when the phone does not allow exact alarms, and opens that setting', async () => {
    allowed.mockReturnValue(false);
    await startRun('2026-12-06');
    renderScreen();

    fireEvent.press(await screen.findByRole('switch', { name: 'Daily reminder' }));

    await waitFor(() => expect(isOn()).toBe(true));
    expect(await screen.findByText(alarmsLine)).toBeTruthy();
    fireEvent.press(screen.getByTestId('plan-reminder-allow-alarms'));
    expect(openExactAlarmSettings).toHaveBeenCalledTimes(1);
  });

  it('drops the Alarms & reminders line once they are allowed and the app is back', async () => {
    allowed.mockReturnValue(false);
    await startRun('2026-12-06');
    await savedReminders([RUN]);
    renderScreen();
    expect(await screen.findByText(alarmsLine)).toBeTruthy();

    allowed.mockReturnValue(true);
    act(() => {
      for (const [, listener] of (AppState.addEventListener as jest.Mock).mock.calls) {
        listener('active');
      }
    });

    await waitFor(() => expect(screen.queryByText(alarmsLine)).toBeNull());
    expect(isOn()).toBe(true);
  });

  it('shows no Alarms & reminders line while the reminder is off or exact alarms are allowed', async () => {
    allowed.mockReturnValue(false);
    await startRun('2026-12-06');
    renderScreen();
    await screen.findByText('Daily reminder');
    expect(screen.queryByText(alarmsLine)).toBeNull();

    allowed.mockReturnValue(true);
    fireEvent.press(reminderSwitch());
    await waitFor(() => expect(isOn()).toBe(true));
    expect(screen.queryByText(alarmsLine)).toBeNull();
  });

  it('refuses a ninth reminder without asking for permission', async () => {
    await startRun('2026-12-06');
    await savedReminders(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']);
    renderScreen();

    fireEvent.press(await screen.findByRole('switch', { name: 'Daily reminder' }));

    expect(
      await screen.findByText(
        'You can have reminders for up to 8 plans. Turn one off in another plan’s settings to add this one.'
      )
    ).toBeTruthy();
    expect(isOn()).toBe(false);
    expect(permission).not.toHaveBeenCalled();
    expect(eventsNamed(AnalyticsEvent.READING_PLAN_REMINDER_SET)).toHaveLength(0);
  });
});

describe('settings of a run that is no longer followed', () => {
  it.each([
    [
      'stopped on another phone',
      RUN,
      async () => {
        await startRun('2026-12-06');
        await fetch(`${BASE}/me/${RUN}?today=${TODAY}`, { method: 'DELETE' });
      },
    ],
    ['not on this account', mockRunId(99), async () => {}],
  ])('opens My Plans with the notice for a run %s', async (_why, id, arrange) => {
    await arrange();
    mockParams = { subscriptionId: id };
    renderScreen();

    await waitFor(() =>
      expect(router.dismissTo).toHaveBeenCalledWith('/plans?notice=no-longer-followed')
    );
    expect(screen.queryByTestId('plans-retry')).toBeNull();
  });
});

describe('a failed refresh', () => {
  it('keeps the settings on screen when a background refresh fails', async () => {
    await startRun('2026-12-06');
    renderScreen();
    expect(await screen.findByText('Sun, Dec 6, 2026')).toBeTruthy();

    server.use(
      http.get(`${BASE}/me/:subscriptionId`, () =>
        HttpResponse.json(
          { error: 'INTERNAL_SERVER_ERROR', message: 'An unexpected error occurred' },
          { status: 500 }
        )
      )
    );
    await act(async () => {
      await client.refetchQueries();
      await new Promise((resolve) => setTimeout(resolve, 100));
    });

    expect(screen.getByText('Sun, Dec 6, 2026')).toBeTruthy();
    expect(screen.queryByTestId('plans-retry')).toBeNull();
  });
});
