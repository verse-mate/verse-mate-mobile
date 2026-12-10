import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useAuth } from '@/contexts/AuthContext';
import { refreshPlanReminders } from '@/lib/notifications/plan-reminders';

export function usePlanReminders(): void {
  const { user, isLoading } = useAuth();
  const userId = user?.id ?? null;

  useEffect(() => {
    if (isLoading || !userId) return;
    void refreshPlanReminders();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refreshPlanReminders();
    });
    return () => subscription.remove();
  }, [userId, isLoading]);
}
