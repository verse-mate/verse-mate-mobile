import { render, screen } from '@testing-library/react-native';
import * as Notifications from 'expo-notifications';
import { ReminderCard } from '@/components/reading-plans/reminder-card.web';
import {
  clearPlanReminders,
  refreshPlanReminders,
  removePlanReminder,
  syncPlanReminder,
} from '@/lib/notifications/plan-reminders.web';
import type { Run } from '@/lib/reading-plans/types';

jest.mock('expo-notifications', () => ({
  scheduleNotificationAsync: jest.fn(),
  cancelScheduledNotificationAsync: jest.fn(),
  getAllScheduledNotificationsAsync: jest.fn(),
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
}));

const run = { subscriptionId: 'run-1', slug: 'gospels-in-30-days', title: 'Gospels' } as Run;

describe('plan reminders on the web', () => {
  it('schedules, cancels and asks for nothing', async () => {
    await syncPlanReminder(run);
    await removePlanReminder('run-1');
    await clearPlanReminders();
    await refreshPlanReminders();

    for (const call of Object.values(Notifications)) {
      if (jest.isMockFunction(call)) expect(call).not.toHaveBeenCalled();
    }
  });

  it('says reminders live in the apps, with no switch to turn on', () => {
    render(<ReminderCard run={run} />);

    expect(screen.getByText('Reminders are available in the iOS and Android apps.')).toBeTruthy();
    expect(screen.queryByRole('switch')).toBeNull();
  });
});
