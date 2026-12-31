import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useAuth } from '@/contexts/AuthContext';
import { useOfflineContext } from '@/contexts/OfflineContext';
import { useAppLanguage } from '@/lib/i18n/app-language';
import { refreshPlanReminders } from '@/lib/notifications/plan-reminders';

export function usePlanReminders(): void {
  const { user, isLoading } = useAuth();
  const { isOnline } = useOfflineContext();
  const lang = useAppLanguage();
  const userId = user?.id ?? null;

  useEffect(() => {
    if (isLoading || !userId || !lang || !isOnline) return;
    void refreshPlanReminders();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refreshPlanReminders();
    });
    return () => subscription.remove();
  }, [userId, isLoading, lang, isOnline]);
}
