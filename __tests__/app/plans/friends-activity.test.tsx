import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, screen, waitFor } from '@testing-library/react-native';
import { AppState, Linking } from 'react-native';
import { initI18n } from '@/lib/i18n';
import { turnFriendsActivityOff } from '@/lib/notifications/friends-activity';
import { setDailyVerseNotificationEnabled } from '@/lib/notifications/push-token-storage';
import { mockGroupsServer, resetMockPlanGroups } from '../../mocks/handlers/plan-groups.handlers';
import {
  MOCK_ACCOUNT,
  openMockRun,
  resetMockReadingPlans,
} from '../../mocks/handlers/reading-plans.handlers';
import { mockPhone, phoneHandlers, resetMockPhone } from '../../mocks/phone';
import {
  allow,
  openDay,
  openSettings,
  PLAN,
  press,
  SLUG,
  shared,
  TODAY,
} from '../../mocks/plan-app';
import { server } from '../../mocks/server';

jest.mock('expo-router', () => jest.requireActual('../../mocks/trip').mockExpoRouter);
jest.mock('expo-notifications', () => jest.requireActual('../../mocks/phone').mockNotifications);
jest.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user-1' }, isAuthenticated: true }),
}));
jest.unmock('@/contexts/ToastContext');
jest.mock('@/components/bible/HamburgerMenu', () => ({ HamburgerMenu: () => null }));
jest.mock('@/lib/analytics/analytics', () => ({ analytics: { track: jest.fn() } }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

const JOINED = 'Bruno joined you';
const OFF_NOTE =
  'Notifications are off for VerseMate, so we can’t tell you. Turn them on in your phone’s settings.';

const openPhoneSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
const listen = jest.spyOn(AppState, 'addEventListener');

const comeBackToTheApp = () =>
  act(async () => {
    for (const [event, listener] of listen.mock.calls) {
      if (event === 'change') (listener as (state: string) => void)('active');
    }
  });

const LONG_ENOUGH = { timeout: 5000 };
const offered = (title = JOINED) => screen.findByText(title, {}, LONG_ENOUGH);
const told = (sends: Partial<NonNullable<typeof mockPhone.sends>>) =>
  waitFor(() => expect(mockPhone.sends).toMatchObject(sends), LONG_ENOUGH);
const friendsOn = async () =>
  waitFor(async () => expect(await friendsSwitch()).toBeChecked(), LONG_ENOUGH);

const friendsSwitch = () => screen.findByRole('switch', { name: 'Friends’ Activity' });

/** Long enough for the offer to be made, had there been one */
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 900)));

beforeAll(async () => {
  await initI18n();
});

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  await setDailyVerseNotificationEnabled(false);
  resetMockReadingPlans();
  resetMockPlanGroups();
  resetMockPhone();
  allow({ 'reading-plans': true, 'plan-groups': true });
  server.use(...phoneHandlers);
});

describe('the offer to be told about friends', () => {
  it('is made once somebody joined, and accepting it has the phone ask and turns the switch on', async () => {
    const { run } = shared(TODAY, { Bruno: [] });
    openDay(run);
    expect(await offered()).toBeTruthy();
    await press('friends-activity-turn-on');

    await told({ dailyVerse: false, friendsActivity: true });
    expect(mockPhone.timesAsked).toBe(1);
    expect(screen.queryByText(JOINED)).toBeNull();
    await press('plan-day-menu');
    await press('plan-menu-settings');
    await friendsOn();
  });

  it('tells a reader who has just joined about the plan, not about somebody else', async () => {
    const { run } = shared(TODAY, { Bruno: [] }, 'friend-bruno');
    openDay(run);
    expect(await offered(`You’re reading ${PLAN} together`)).toBeTruthy();
  });

  it('is not made twice, and a no leaves the switch off also once the phone allows it', async () => {
    const { run } = shared(TODAY, { Bruno: [] });
    openDay(run);
    await offered();
    await press('friends-activity-not-now');
    expect(mockPhone.timesAsked).toBe(0);
    screen.unmount();

    openDay(run);
    await screen.findByTestId('plan-people');
    await settle();
    expect(screen.queryByText(JOINED)).toBeNull();
    screen.unmount();

    mockPhone.permission = 'granted';
    openSettings(run);
    expect(await friendsSwitch()).not.toBeChecked();
    expect(mockPhone.sends).toBeNull();
  });

  it('waits while the reader is alone in the plan, and while something else is open', async () => {
    const { run } = shared(TODAY);
    openDay(run);
    await screen.findByText('Nobody has joined yet.');
    await settle();
    expect(screen.queryByTestId('friends-activity-turn-on')).toBeNull();
    screen.unmount();

    resetMockPlanGroups();
    resetMockReadingPlans();
    const withBruno = shared(TODAY, { Bruno: [] });
    openDay(withBruno.run);
    await press('plan-people');
    await settle();
    expect(screen.queryByText(JOINED)).toBeNull();
  });

  it('is not made where the phone already allows notifications: they are just on', async () => {
    resetMockPhone({ permission: 'granted' });
    const { run } = shared(TODAY, { Bruno: [] });
    openDay(run);
    await told({ friendsActivity: true });
    expect(screen.queryByText(JOINED)).toBeNull();
  });

  it('shows the way to the phone’s settings when the phone no longer asks, and turns on after it', async () => {
    resetMockPhone({ permission: 'denied' });
    const { run } = shared(TODAY, { Bruno: [] });
    openDay(run);
    await offered();
    await press('friends-activity-turn-on');
    expect(await screen.findByText('Notifications are off for VerseMate')).toBeTruthy();
    await press('friends-activity-open-settings');
    expect(openPhoneSettings).toHaveBeenCalledTimes(1);
    expect(mockPhone.sends).toBeNull();

    mockPhone.permission = 'granted';
    await comeBackToTheApp();
    await told({ dailyVerse: false, friendsActivity: true });
  });
});

describe('Friends’ Activity in the settings', () => {
  it('is only for a shared plan', async () => {
    const { run } = openMockRun(MOCK_ACCOUNT, SLUG, TODAY);
    openSettings(run);
    await screen.findByTestId('plan-stop');
    expect(screen.queryByRole('switch', { name: 'Friends’ Activity' })).toBeNull();
  });

  it('stays off in another shared plan once it was turned off', async () => {
    resetMockPhone({ permission: 'granted' });
    const { run } = shared(TODAY, { Bruno: [] });
    openDay(run);
    await told({ friendsActivity: true });
    await press('plan-day-menu');
    await press('plan-menu-settings');
    await friendsOn();
    await press('friends-activity');
    await waitFor(() => expect(mockPhone.sends).toBeNull());
    expect(await friendsSwitch()).not.toBeChecked();
    screen.unmount();

    resetMockReadingPlans();
    mockGroupsServer.groups = [];
    openDay(shared(TODAY, { Clara: [] }).run);
    await screen.findByTestId('plan-people');
    await settle();
    expect(mockPhone.sends).toBeNull();
  });

  it('says why it stays off when the phone refuses, with the way to allow it', async () => {
    resetMockPhone({ answer: 'denied' });
    const { run } = shared(TODAY, { Bruno: [] });
    await turnFriendsActivityOff('user-1');
    openSettings(run);
    await press('friends-activity');
    expect(await screen.findByText(OFF_NOTE)).toBeTruthy();
    expect(await friendsSwitch()).not.toBeChecked();
    await press('friends-activity-open-settings');
    expect(openPhoneSettings).toHaveBeenCalledTimes(1);

    mockPhone.permission = 'granted';
    await comeBackToTheApp();
    await friendsOn();
    expect(screen.queryByText(OFF_NOTE)).toBeNull();
  });

  it('stays as it was when the server cannot be told, and says so', async () => {
    resetMockPhone({ permission: 'granted' });
    const { run } = shared(TODAY, { Bruno: [] });
    openDay(run);
    await told({ friendsActivity: true });
    await press('plan-day-menu');
    await press('plan-menu-settings');
    await friendsOn();
    mockPhone.serverDown = true;
    await press('friends-activity');
    expect(await screen.findByText(/Couldn’t turn off Friends’ Activity/)).toBeTruthy();
    expect(await friendsSwitch()).toBeChecked();
  });
});
