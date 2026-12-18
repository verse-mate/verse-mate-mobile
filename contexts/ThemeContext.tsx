/**
 * Theme Context
 *
 * Manages theme preference (auto/light/dark) with AsyncStorage persistence.
 * Resolves 'auto' preference to system color scheme and provides theme-aware
 * colors from theme/tokens.
 *
 * Pattern based on useBibleVersion hook for AsyncStorage persistence.
 *
 * @see Task 4.4 - Analytics tracking for theme_preference
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import { LightSensor } from 'expo-sensors';
import * as SystemUI from 'expo-system-ui';
import React, { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Platform, useColorScheme } from 'react-native';
import SunCalc from 'suncalc';

import { getColors, radii, spacing, type ThemeMode, typography } from '@/theme/tokens';
import { getPostHogInstance } from '@/lib/analytics/posthog-provider';
import { setNavigationBarButtonStyle } from '@/modules/system-bars';

// ============================================================================
// Types
// ============================================================================

/**
 * User's theme preference setting
 * - 'auto': Follow system color scheme
 * - 'light': Always use light theme
 * - 'dark': Always use dark theme
 * - 'sunrise_sunset': Switch based on calculated solar position
 * - 'ambient': Switch based on ambient light sensor
 */
export type ThemePreference = 'auto' | 'light' | 'dark' | 'sunrise_sunset' | 'ambient';

/**
 * Theme context value provided to all consumers
 */
export interface ThemeContextValue {
  /** User's theme preference (what they selected) */
  preference: ThemePreference;
  /** Resolved theme mode (actual light/dark in use) */
  mode: ThemeMode;
  /** Current color palette for the active theme */
  colors: ReturnType<typeof getColors>;
  /** Typography scale (theme-independent — same values in light + dark) */
  typography: typeof typography;
  /** Spacing scale (theme-independent) */
  spacing: typeof spacing;
  /** Radius scale (theme-independent) */
  radii: typeof radii;
  /** Update theme preference and persist to AsyncStorage */
  setPreference: (preference: ThemePreference) => Promise<void>;
  /** Whether theme is still loading from AsyncStorage */
  isLoading: boolean;
}

// ============================================================================
// Context
// ============================================================================

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

// ============================================================================
// Constants
// ============================================================================

const THEME_PREFERENCE_KEY = 'theme-preference';
const DEFAULT_PREFERENCE: ThemePreference = 'auto';

// ============================================================================
// Provider Component
// ============================================================================

interface ThemeProviderProps {
  children: ReactNode;
}

export function ThemeProvider({ children }: ThemeProviderProps) {
  const systemColorScheme = useColorScheme();

  // State
  const [preference, setPreferenceState] = useState<ThemePreference>(DEFAULT_PREFERENCE);
  const [isLoading, setIsLoading] = useState(true);
  const [coords, setCoords] = useState<Location.LocationObjectCoords | null>(null);
  const [now, setNow] = useState(new Date());
  const [ambientMode, setAmbientMode] = useState<ThemeMode>('light');

  // Handle ambient light sensor
  useEffect(() => {
    if (preference !== 'ambient') return;

    // Ambient light sensor is restricted on iOS
    if (Platform.OS === 'ios') return;

    // Set update interval to 1s to save battery and reduce jitter
    LightSensor.setUpdateInterval(3000);

    const subscription = LightSensor.addListener(({ illuminance }) => {
      // Hysteresis to prevent flickering:
      // Dark if < 50 lux (dim room/night)
      // Light if > 80 lux (bright room/day)
      // No change in between (dead zone)
      if (illuminance < 50) {
        setAmbientMode('dark');
      } else if (illuminance > 80) {
        setAmbientMode('light');
      }
    });

    return () => {
      subscription?.remove();
    };
  }, [preference]);

  // Update time every minute to check for sunrise/sunset transitions
  useEffect(() => {
    if (preference !== 'sunrise_sunset') return;

    const interval = setInterval(() => {
      setNow(new Date());
    }, 60000); // Check every minute

    return () => clearInterval(interval);
  }, [preference]);

  // Request location when sunrise_sunset is selected
  useEffect(() => {
    if (preference === 'sunrise_sunset' && !coords) {
      (async () => {
        try {
          const { status } = await Location.requestForegroundPermissionsAsync();
          if (status !== 'granted') {
            console.warn('Permission to access location was denied');
            // We could revert to 'auto' here, but keeping 'sunrise_sunset'
            // with a fallback (e.g. 6am/6pm default) might be better UX
            // or just defaulting to light/dark until permission is granted.
            return;
          }

          const location = await Location.getCurrentPositionAsync({});
          setCoords(location.coords);
        } catch (error) {
          console.error('Error getting location:', error);
        }
      })();
    }
  }, [preference, coords]);

  // Calculate sunrise/sunset mode
  let sunriseSunsetMode: ThemeMode = 'light'; // Default fallback
  if (coords) {
    const times = SunCalc.getTimes(now, coords.latitude, coords.longitude);
    // valid times are dates, invalid are "Invalid Date"
    if (!isNaN(times.sunrise.getTime()) && !isNaN(times.sunset.getTime())) {
      if (now >= times.sunrise && now < times.sunset) {
        sunriseSunsetMode = 'light';
      } else {
        sunriseSunsetMode = 'dark';
      }
    }
  }

  // Resolve preference to actual theme mode
  // If preference is 'auto', use system color scheme
  // If 'sunrise_sunset', use calculated mode based on location
  // If 'ambient', use mode from light sensor
  const mode: ThemeMode = preference === 'auto'
    ? (systemColorScheme === 'dark' ? 'dark' : 'light')
    : preference === 'sunrise_sunset'
      ? sunriseSunsetMode
      : preference === 'ambient'
        ? ambientMode
        : preference;

  // Get colors for current mode
  const colors = getColors(mode);

  // Update Android System UI when theme changes
  // Note: Initial edge-to-edge setup is handled in app/_layout.tsx
  // This effect handles theme changes after app has loaded
  useEffect(() => {
    if (Platform.OS === 'android' && !isLoading) {
      // Update root window background when theme changes
      SystemUI.setBackgroundColorAsync(colors.background);

      setNavigationBarButtonStyle(mode === 'dark' ? 'light' : 'dark');
    }
  }, [mode, colors.background, isLoading]);

  // Load theme preference from AsyncStorage on mount
  useEffect(() => {
    const loadThemePreference = async () => {
      try {
        const stored = await AsyncStorage.getItem(THEME_PREFERENCE_KEY);
        if (stored && (
          stored === 'auto' ||
          stored === 'light' ||
          stored === 'dark' ||
          stored === 'sunrise_sunset' ||
          stored === 'ambient'
        )) {
          // On web, sensor/location-dependent modes aren't available — fall back to 'auto'
          const sanitized = Platform.OS === 'web' && (stored === 'sunrise_sunset' || stored === 'ambient')
            ? 'auto'
            : stored;
          setPreferenceState(sanitized as ThemePreference);
        }
      } catch (error) {
        console.error('Failed to load theme preference:', error);
        // Continue with default preference on error
      } finally {
        setIsLoading(false);
      }
    };

    loadThemePreference();
  }, []);

  // Listen to system color scheme changes when preference is 'auto'
  // This ensures theme updates when user changes system dark mode while app is active
  useEffect(() => {
    if (preference === 'auto') {
      // Mode will automatically update due to dependency on systemColorScheme
      // No action needed here, just documenting the behavior
    }
  }, [preference, systemColorScheme]);

  // Function to update theme preference and persist to AsyncStorage
  const setPreference = async (newPreference: ThemePreference) => {
    try {
      // Optimistically update state first for immediate UI feedback
      setPreferenceState(newPreference);

      // Persist to AsyncStorage
      await AsyncStorage.setItem(THEME_PREFERENCE_KEY, newPreference);

      // Track analytics: Update user property for theme_preference (Task 4.4)
      // Use PostHog's capture with $set to update person properties for anonymous users
      // This ensures the property is set even if user is not logged in
      const posthog = getPostHogInstance();
      if (posthog) {
        // Use capture with $set to update person properties
        // This works for both anonymous and identified users
        posthog.capture('$set', {
          $set: { theme_preference: newPreference },
        });
      }
    } catch (error) {
      console.error('Failed to save theme preference:', error);

      // Check if it's a quota exceeded error
      if (error instanceof Error && error.message.includes('QuotaExceededError')) {
        // Still keep the optimistic update - preference changes even if save fails
        console.warn('Storage quota exceeded. Theme preference not persisted.');
      }

      // Don't throw - we want to allow theme changes even if storage fails
      // The preference will revert to previous value on next app launch
    }
  };

  const value: ThemeContextValue = {
    preference,
    mode,
    colors,
    typography,
    spacing,
    radii,
    setPreference,
    isLoading,
  };

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

// ============================================================================
// Hook
// ============================================================================

/**
 * Hook to access theme context
 *
 * @throws Error if used outside ThemeProvider
 *
 * @example
 * ```tsx
 * function MyComponent() {
 *   const { colors, mode, preference, setPreference } = useTheme();
 *
 *   return (
 *     <View style={{ backgroundColor: colors.background }}>
 *       <Text style={{ color: colors.textPrimary }}>
 *         Current theme: {mode}
 *       </Text>
 *     </View>
 *   );
 * }
 * ```
 */
export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);

  if (context === undefined) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }

  return context;
}

/**
 * Hands the theme to content that renders outside the provider.
 *
 * A gorhom BottomSheetModal draws through a portal above `ThemeProvider`, so anything inside it that
 * calls `useTheme()` (the drawer header, an icon, the blurred backdrop) throws and takes the app
 * down. The sheet reads the theme where it exists and wraps its portal content in this.
 */
export function ThemeBridge({ value, children }: { value: ThemeContextValue; children: ReactNode }) {
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
