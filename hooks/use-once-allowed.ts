/** Runs when the reader comes back from the phone's settings and VerseMate may send notifications */

import * as Notifications from 'expo-notifications';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { isGranted } from '@/lib/notifications/notification-permission';

export function useOnceAllowed(waiting: boolean, onAllowed: () => void) {
  const latest = useRef(onAllowed);
  latest.current = onAllowed;
  useEffect(() => {
    if (!waiting) return;
    const subscription = AppState.addEventListener('change', async (state) => {
      if (state !== 'active') return;
      if (isGranted(await Notifications.getPermissionsAsync())) latest.current();
    });
    return () => subscription.remove();
  }, [waiting]);
}
