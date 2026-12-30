/** Runs when the reader comes to the screen, and when they come back to the app with it open */

import { useFocusEffect } from 'expo-router';
import { useCallback, useRef } from 'react';
import { AppState } from 'react-native';

export function useComingBack(refresh: () => void) {
  const latest = useRef(refresh);
  latest.current = refresh;
  useFocusEffect(
    useCallback(() => {
      latest.current();
      const subscription = AppState.addEventListener('change', (state) => {
        if (state === 'active') latest.current();
      });
      return () => subscription.remove();
    }, [])
  );
}
