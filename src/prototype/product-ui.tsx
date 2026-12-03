import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import { DarkTheme, DefaultTheme, ThemeProvider } from '@react-navigation/native';
import { QueryClientProvider } from '@tanstack/react-query';
import { type ReactNode, useEffect, useSyncExternalStore } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { AudioPlayerProvider } from '@/contexts/AudioPlayerContext';
import { AuthProvider } from '@/contexts/AuthContext';
import { BottomBarInsetProvider } from '@/contexts/BottomBarInsetContext';
import { DeviceInfoProvider } from '@/contexts/DeviceInfoContext';
import { OfflineProvider } from '@/contexts/OfflineContext';
import { ThemeProvider as CustomThemeProvider, useTheme } from '@/contexts/ThemeContext';
import { ToastProvider } from '@/contexts/ToastContext';
import { StubAudioEngine } from '@/lib/audio/stubAudioEngine';
import { I18nProvider } from '@/lib/i18n/I18nProvider';
import { queryClient } from '@/lib/query-client';

export type Variant = { theme?: string; locale?: string };

export type ProductUi = {
  Providers: (props: { children: ReactNode }) => ReactNode;
  applyVariant?: (variant: Variant) => void;
  onStateChange?: () => void;
};

const audioEngine = new StubAudioEngine();
let wantedTheme: 'light' | 'dark' = 'light';
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

function VariantTheme({ children }: { children: ReactNode }) {
  const wanted = useSyncExternalStore(subscribe, () => wantedTheme);
  const { preference, setPreference, mode } = useTheme();
  useEffect(() => {
    if (preference !== wanted) void setPreference(wanted);
  }, [preference, wanted, setPreference]);
  return (
    <ThemeProvider value={mode === 'dark' ? DarkTheme : DefaultTheme}>{children}</ThemeProvider>
  );
}

function Providers({ children }: { children: ReactNode }) {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <BottomSheetModalProvider>
        <I18nProvider>
          <QueryClientProvider client={queryClient}>
            <AuthProvider>
              <CustomThemeProvider>
                <VariantTheme>
                  <DeviceInfoProvider>
                    <OfflineProvider>
                      <ToastProvider>
                        <AudioPlayerProvider engine={audioEngine}>
                          <BottomBarInsetProvider>{children}</BottomBarInsetProvider>
                        </AudioPlayerProvider>
                      </ToastProvider>
                    </OfflineProvider>
                  </DeviceInfoProvider>
                </VariantTheme>
              </CustomThemeProvider>
            </AuthProvider>
          </QueryClientProvider>
        </I18nProvider>
      </BottomSheetModalProvider>
    </GestureHandlerRootView>
  );
}

export const productUi: ProductUi = {
  Providers,
  applyVariant: ({ theme }) => {
    const next = theme === 'dark' ? 'dark' : 'light';
    if (next === wantedTheme) return;
    wantedTheme = next;
    for (const listener of listeners) listener();
  },
};
