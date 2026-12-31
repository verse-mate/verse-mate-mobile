/**
 * Root Layout
 *
 * Main application layout that wraps all screens with theme provider
 * and React Query provider. Handles app launch logic to navigate to
 * last read position or default to Genesis 1. Also handles deep links
 * for chapter sharing.
 *
 * @see Task Group 9.5 - Implement app launch logic
 * @see Task Group 4 - Deep Link Handling
 */

import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import { QueryClientProvider } from '@tanstack/react-query';
import Constants from 'expo-constants';
import * as Linking from 'expo-linking';
import * as NavigationBar from 'expo-navigation-bar';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { AppState, type AppStateStatus, Platform, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTabletWindow } from '@/hooks/use-page-margin';
import { appRevealed, stopAwaitingChapter } from '@/lib/analytics/app-timings';
import { resolveApiBaseUrl } from '@/lib/api/base-url';
import 'react-native-reanimated';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { AppErrorBoundary } from '@/components/AppErrorBoundary';
import { MobileAudioPlayerRoot } from '@/components/bible/MobileAudioPlayerRoot';
import { LaunchAnimation } from '@/components/launch/LaunchAnimation';
import { AudioPlayerProvider } from '@/contexts/AudioPlayerContext';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { BottomBarInsetProvider } from '@/contexts/BottomBarInsetContext';
import { DeviceInfoProvider } from '@/contexts/DeviceInfoContext';
import { FoldProvider } from '@/contexts/FoldContext';
import { OfflineProvider } from '@/contexts/OfflineContext';
import { ThemeProvider as CustomThemeProvider, useTheme } from '@/contexts/ThemeContext';
import { ToastProvider } from '@/contexts/ToastContext';
import { PlanProgressProvider } from '@/hooks/reading-plans/use-plan-progress';
import { preloadAllTopicsCache } from '@/hooks/topics/use-cached-topics';
import { useLanguageSync } from '@/hooks/use-language-sync';
import { usePlanReminders } from '@/hooks/use-plan-reminders';
import { usePushNotifications } from '@/hooks/use-push-notifications';
import { AnalyticsEvent, analytics } from '@/lib/analytics';
import {
  trackAudioPlaybackCompleted,
  trackAudioPlaybackPaused,
  trackAudioPlaybackStarted,
} from '@/lib/analytics/audio-events';
import { AppPostHogProvider } from '@/lib/analytics/posthog-provider';
import { authenticatedFetch } from '@/lib/api/authenticated-fetch';
import { setupClientInterceptors } from '@/lib/api/client-interceptors';
import { ExpoAudioEngine } from '@/lib/audio/expoAudioEngine';
import { StubAudioEngine } from '@/lib/audio/stubAudioEngine';
import { recordChapterHeard } from '@/lib/badges/activity';
import { I18nProvider } from '@/lib/i18n/I18nProvider';
import { resolveJesusDeepLink } from '@/lib/jesus/deep-link';
import { claimLaunchAnimation } from '@/lib/launch/launch-animation-once';
import { installPerfSession, perfSpan } from '@/lib/perf';
import { queryClient } from '@/lib/query-client';
import { setNavigationBarButtonStyle } from '@/modules/system-bars';
import { UpgradePromptScreen } from '@/src/screens/UpgradePromptScreen';
import { checkVersionPolicy } from '@/src/services/versionPolicy';
import { runAfterInteractions } from '@/utils/after-interactions';
import { openAtLaunch, openFromOutside, openOverBible } from '@/utils/open-from-outside';
import { planLinkRoute, screenLinkRoute } from '@/utils/plan-link';
import {
  buildWidgetVerseRoute,
  parseChapterShareUrl,
} from '@/utils/sharing/generate-chapter-share-url';
import { parseTopicShareUrl, topicBySlugUrl } from '@/utils/sharing/generate-topic-share-url';
import { ONBOARDING_KEY } from './onboarding';

// Keep the splash screen visible while we fetch last read position
SplashScreen.preventAutoHideAsync();

/**
 * iPhone and iPad only: their launch screen is the plain page colour, which the animation starts
 * from. Android's launch screen shows the app icon, and automated test runs should not wait.
 */
const PLAYS_LAUNCH_ANIMATION =
  Platform.OS === 'ios' &&
  process.env.APP_ENV !== 'e2e-test' &&
  process.env.EXPO_PUBLIC_APP_ENV !== 'e2e-test';

const launchAnimationPlays = PLAYS_LAUNCH_ANIMATION
  ? claimLaunchAnimation(AsyncStorage)
  : Promise.resolve(false);

// TASK-009 / TASK-017: single AudioPlayerProvider instance, app-lifecycle.
// E2E test runs use the in-memory StubAudioEngine to avoid native deps;
// every other build uses the real expo-audio engine.
// Mounted here (not inside the provider tree) so the engine's event
// listeners survive React re-renders.
const audioEngine =
  process.env.APP_ENV === 'e2e-test' ? new StubAudioEngine() : new ExpoAudioEngine();

// Set up client interceptors for authentication
// Must be called before any API requests
setupClientInterceptors();

/**
 * Inner Layout Component
 *
 * Handles React Navigation theme, deep link navigation, and splash screen management.
 * Must be inside ThemeProvider to access theme context.
 */
function RootLayoutInner() {
  const { mode, colors, isLoading: themeLoading } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const segments = useSegments();
  const onboardingShowing = segments[0] === 'onboarding';
  const hasInitialized = useRef(false);
  const openedElsewhere = !!segments[0] && segments[0] !== 'bible';
  useEffect(() => {
    if (openedElsewhere) stopAwaitingChapter();
  }, [openedElsewhere]);
  // On a tablet-sized window the sign-in screens are a dialog over the app, not the page sheet
  // that stretches across most of a landscape screen: they draw their own card and blurred
  // backdrop (see AuthScreen), so the route itself is see-through.
  const authAsDialog = useTabletWindow();

  // GH-281: push notifications — foreground handler, login registration, and
  // tap routing (incl. cold-start).
  usePushNotifications();
  usePlanReminders();
  useLanguageSync();
  const [upgradeState, setUpgradeState] = useState<{
    mustUpgrade: boolean;
    currentVersion: string;
    minVersion: string;
    dismissed: boolean;
  }>({ mustUpgrade: false, currentVersion: '', minVersion: '', dismissed: false });

  // The launch animation covers the app from the first frame, starts when the launch screen is
  // hidden, and is taken away when it has finished. See `LaunchAnimation`
  const [launch, setLaunch] = useState<'waiting' | 'playing' | 'done'>(
    PLAYS_LAUNCH_ANIMATION ? 'waiting' : 'done'
  );
  const finishLaunch = useCallback(() => {
    setLaunch('done');
    appRevealed();
  }, []);

  // Dev-only JS-thread perf monitor. Starts at launch and emits its report when
  // the app backgrounds, so a Maestro flow plus `adb ... KEYCODE_HOME` can
  // capture a run with no UI to tap. No-op in release builds.
  // biome-ignore lint/correctness/useExhaustiveDependencies: run once on mount
  useEffect(() => installPerfSession(), []);

  /**
   * Own the startup window, so a block during it is attributable.
   *
   * The worst JS block in every capture is ~2s within the first two seconds and the top three
   * blocks all had NO span open — which is why startup has never been explained. This span
   * covers boot until the splash is hidden, so anything expensive in there stops being
   * anonymous, and the finer spans in OfflineContext say which part.
   */
  const startupSpanRef = useRef<(() => void) | null>(null);
  if (startupSpanRef.current === null) {
    startupSpanRef.current = perfSpan('startup.toFirstPaint');
  }
  const endStartupSpan = () => {
    startupSpanRef.current?.();
    startupSpanRef.current = null;
  };
  // Closed after the first commit as well as on the splash-hide path. The splash path alone
  // left the span open in the capture — it never appeared in the report — and an open span is
  // worse than none, because it silently owns every later block.
  useEffect(() => {
    endStartupSpan();
    return () => endStartupSpan();
  }, []);

  // Check version policy on app startup (T8)
  // biome-ignore lint/correctness/useExhaustiveDependencies: run once on mount
  useEffect(() => {
    async function runVersionCheck() {
      if (Platform.OS === 'web') return;
      const currentVersion = Constants.expoConfig?.version ?? '0.0.0';
      const result = await checkVersionPolicy(currentVersion);
      if (result.mustUpgrade) {
        setUpgradeState({
          mustUpgrade: true,
          currentVersion,
          minVersion: result.minVersion,
          dismissed: false,
        });
      }
    }
    runVersionCheck();
  }, []);

  // Check onboarding status
  // biome-ignore lint/correctness/useExhaustiveDependencies: router.replace is stable but not typed as such
  useEffect(() => {
    async function checkOnboarding() {
      // Skip during SSR on web (no window/localStorage)
      if (Platform.OS === 'web' && typeof window === 'undefined') return;

      // Avoid redirecting if already on the onboarding screen
      if (segments[0] === 'onboarding') return;

      try {
        const hasSeenOnboarding = await AsyncStorage.getItem(ONBOARDING_KEY);
        if (hasSeenOnboarding !== 'true') {
          router.replace('/onboarding');
        }
      } catch (error) {
        console.error('Error checking onboarding status:', error);
      }
    }

    if (!themeLoading) {
      checkOnboarding();
    }
  }, [themeLoading, segments]);

  /**
   * Handle deep link navigation
   *
   * Listens for incoming deep links and navigates to the appropriate chapter.
   * Validates bookId and chapterNumber before navigation.
   * Falls back to Genesis 1 for invalid links.
   */
  useEffect(() => {
    const router = { replace: openFromOutside };

    /**
     * Process a deep link URL
     *
     * Handles both Bible chapter and topic deep links:
     * - Bible chapters: /bible/{bookSlug|bookId}/{chapterNumber}
     * - Topics: /topic/{category-slug}/{topic-slug}
     *
     * @param url - The incoming deep link URL
     * @param launched - Whether the link started the app
     */
    const handleDeepLink = async (url: string | null, launched = false) => {
      if (!url) return;

      const planRoute = planLinkRoute(url);
      if (planRoute) {
        if (launched) openAtLaunch(planRoute);
        else openFromOutside(planRoute);
        return;
      }

      try {
        // Handle names-of-god deep links: versemate://names-of-god/:nameId
        const namesOfGodMatch = url.match(
          /(?:versemate:\/\/\/?|https?:\/\/[^/]+\/)names-of-god\/([^/?#]+)/
        );
        if (namesOfGodMatch) {
          const nameId = namesOfGodMatch[1];
          router.replace(`/names-of-god/${nameId}`);
          return;
        }

        // Handle Jesus deep links: the hub, /jesus/life, and the slug-bearing
        // sections (event, browse, theme, study, entry). The matching lives in lib/jesus/deep-link so
        // the routing table can be tested without mounting the root layout.
        const jesusRoute = resolveJesusDeepLink(url);
        if (jesusRoute) {
          router.replace(jesusRoute);
          return;
        }

        // Try parsing as topic URL first
        const topicParsed = parseTopicShareUrl(url);

        if (topicParsed) {
          // Track analytics - deep_link_opened with { category, slug, source: url }

          const { category, slug } = topicParsed;

          if (__DEV__) console.log('Topic deep link detected:', { category, slug });

          try {
            const baseUrl = resolveApiBaseUrl();

            const response = await authenticatedFetch(topicBySlugUrl(baseUrl, topicParsed));

            if (!response.ok) {
              if (response.status === 404) {
                if (__DEV__) console.warn('Topic deep link not found:', { category, slug });
              } else {
                console.error('Topic deep link API error:', response.status);
              }
              // Fallback to Bible
              router.replace('/bible/1/1');
              return;
            }

            const topicData = await response.json();

            if (topicData?.topic_id) {
              // Navigate to the topic
              router.replace(`/topics/${topicData.topic_id}`);
            } else {
              console.error('Invalid topic response data:', topicData);
              router.replace('/bible/1/1');
            }
          } catch (error) {
            console.error('Error handling topic deep link:', error);
            // Fallback to Bible on network or other errors
            router.replace('/bible/1/1');
          }
          return;
        }

        // Try parsing as Bible chapter URL
        const chapterParsed = parseChapterShareUrl(url);

        if (!chapterParsed) {
          const screen = launched ? null : screenLinkRoute(url);
          if (screen) {
            openOverBible(screen);
            return;
          }
          // TODO: Track analytics - deep_link_failed with { url, error: 'invalid_format' }
          if (__DEV__) console.warn('Failed to parse deep link URL:', url);
          // Fallback to Genesis 1
          router.replace('/bible/1/1');
          return;
        }

        const { bookId, chapterNumber, verseStart, verseEnd, tab } = chapterParsed;

        // Validate bookId (parser already validates 1-66 range)
        if (bookId < 1 || bookId > 66) {
          if (__DEV__) console.warn('Invalid bookId in deep link:', bookId);
          router.replace('/bible/1/1'); // Fallback to Genesis 1
          return;
        }

        // Validate chapterNumber (additional validation happens in chapter screen)
        if (chapterNumber < 1) {
          if (__DEV__) console.warn('Invalid chapterNumber in deep link:', chapterNumber);
          // Navigate to book's first chapter
          router.replace(`/bible/${bookId}/1`);
          return;
        }

        // Verse-of-the-day widget deep link carries ?verseStart (and ?src=widget).
        // Forward to the reader's existing `verse`/`endVerse` params (scroll +
        // highlight) and emit the re-entry analytics event. `tab` is forwarded
        // too — the widget's "Why it matters" zone sends ?tab=summary so the
        // reader opens straight on that insight.
        const isWidget = url.includes('src=widget');
        if (verseStart) {
          if (isWidget) {
            analytics.track(AnalyticsEvent.WIDGET_TAPPED, {
              bookId,
              chapterNumber,
              verseStart,
              verseEnd,
              source: 'verse-of-the-day',
            });
          }
          router.replace(
            buildWidgetVerseRoute(bookId, chapterNumber, verseStart, verseEnd, isWidget, tab)
          );
          return;
        }

        // Navigate to the chapter: its text, or the insight tab the link names
        router.replace(`/bible/${bookId}/${chapterNumber}?tab=${tab ?? 'bible'}`);
      } catch (error) {
        // TODO: Track analytics - deep_link_failed with { url, error: error.message }
        console.error('Error handling deep link:', error);
        // Fallback to Genesis 1 on any error
        router.replace('/bible/1/1');
      }
    };

    // On web, Expo Router handles URL routing natively — skip deep link handling
    // to avoid parsing localhost URLs as deep links and causing redirect loops.
    if (Platform.OS === 'web') return;

    // Handle initial URL (app opened from link)
    const getInitialURL = async () => {
      const initialUrl = await Linking.getInitialURL();
      if (initialUrl) {
        handleDeepLink(initialUrl, true);
      }
    };

    // Handle URLs while app is running
    const listener = (event: { url: string }) => {
      handleDeepLink(event.url);
    };

    const subscription = Linking.addEventListener('url', listener);

    // Get initial URL
    getInitialURL();

    // Cleanup subscription on unmount
    return () => {
      // Robust cleanup that handles different SDK versions
      if (subscription && typeof subscription.remove === 'function') {
        subscription.remove();
      }
      // biome-ignore lint/suspicious/noExplicitAny: legacy API support for older Expo SDK versions
      else if (typeof (Linking as any).removeEventListener === 'function') {
        // legacy API support
        // biome-ignore lint/suspicious/noExplicitAny: legacy API support for older Expo SDK versions
        (Linking as any).removeEventListener('url', listener);
      }
    };
  }, []);

  // Best-effort Android widget-install detection (GH-265, Task 18.4).
  // On every foreground, query whether the Verse-of-the-Day widget is on the
  // home screen via react-native-android-widget's getWidgetInfo. Emit
  // WIDGET_INSTALLED once (guarded by an AsyncStorage flag so it fires a single
  // time per install, not on every foreground). Android-only and fully
  // best-effort — any failure is swallowed.
  useEffect(() => {
    if (Platform.OS !== 'android') return;

    const WIDGET_INSTALLED_TRACKED_KEY = 'widget-installed-tracked';

    const checkWidgetInstalled = async () => {
      try {
        const alreadyTracked = await AsyncStorage.getItem(WIDGET_INSTALLED_TRACKED_KEY);
        if (alreadyTracked === 'true') return;

        const { getWidgetInfo } = await import('react-native-android-widget');
        const widgets = await getWidgetInfo('VerseOfTheDay');
        if (widgets.length > 0) {
          analytics.track(AnalyticsEvent.WIDGET_INSTALLED, { platform: 'android' });
          await AsyncStorage.setItem(WIDGET_INSTALLED_TRACKED_KEY, 'true');
        }
      } catch {
        // Best-effort: widget module unavailable or query failed — ignore.
      }
    };

    // Repaint a widget left empty by a failed background fetch. The fallback
    // tells the user to open the app, so opening it must actually fix it — the
    // OS runs the widget's own update task only every few hours. No-ops when
    // today's verse is already cached or no widget is placed.
    const refreshWidgets = async () => {
      try {
        const widgets = await import('@/widgets/widget-task-handler');
        await widgets.refreshWidgets();
      } catch {
        // Best-effort, matching checkWidgetInstalled above: refreshWidgets
        // swallows its own failures, so only the dynamic import can reject.
      }
    };

    // Run on mount (covers cold start) and on each foreground transition.
    checkWidgetInstalled();
    refreshWidgets();
    const subscription = AppState.addEventListener('change', (state: AppStateStatus) => {
      if (state === 'active') {
        checkWidgetInstalled();
        refreshWidgets();
      }
    });

    return () => subscription.remove();
  }, []);

  // Web: copy data-testid → id for Maestro web E2E compatibility
  // Maestro's web driver uses Selenium which matches `id` attribute, not `data-testid`.
  // This MutationObserver mirrors testIDs to id attributes so the same flows work on web.
  useEffect(() => {
    if (Platform.OS !== 'web') return;

    const sync = () => {
      document.querySelectorAll('[data-testid]').forEach((el) => {
        const testId = el.getAttribute('data-testid')!;
        if (el.id !== testId) el.id = testId;
      });
    };

    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-testid'],
    });
    return () => observer.disconnect();
  }, []);

  // System UI setup for Android
  // Note: edgeToEdgeEnabled is set in app.json, which makes nav bar transparent automatically
  useEffect(() => {
    if (Platform.OS !== 'android' || themeLoading || hasInitialized.current) {
      return;
    }

    const applySystemUI = async () => {
      try {
        // Update background color to match theme
        await SystemUI.setBackgroundColorAsync(colors.background);
        setNavigationBarButtonStyle(mode === 'dark' ? 'light' : 'dark');
        // Ensure nav bar is visible (reverting hidden state)
        await NavigationBar.setVisibilityAsync('visible');
      } catch (error) {
        console.error('Failed to apply system UI settings:', error);
      }
    };

    applySystemUI();
    hasInitialized.current = true;
  }, [themeLoading, colors.background, mode]);

  // Hide splash screen with delay to ensure window layout is ready
  useEffect(() => {
    if (!themeLoading) {
      async function hideSplash() {
        if (!(await launchAnimationPlays)) setLaunch('done');
        try {
          // Wait for interactions to complete before hiding splash
          await new Promise((resolve) => {
            runAfterInteractions(() => {
              setTimeout(resolve, 200);
            });
          });
          endStartupSpan();
          await SplashScreen.hideAsync();
        } catch (err) {
          console.error('Error hiding splash screen:', err);
        }
        // The launch animation takes over from the launch screen, hidden or not
        setLaunch((now) => (now === 'waiting' ? 'playing' : now));
        if (!(await launchAnimationPlays)) appRevealed();
      }
      hideSplash();

      // Preload topics cache in background for instant navigation modal access
      preloadAllTopicsCache().catch((err) => {
        console.error('Error preloading topics cache:', err);
      });
    }
  }, [themeLoading]);

  // Select React Navigation theme based on resolved mode
  const navigationTheme = mode === 'dark' ? DarkTheme : DefaultTheme;

  return (
    <AppErrorBoundary>
      <ThemeProvider value={navigationTheme}>
        {/* Every screen keeps clear of the side safe-area insets: iPhone Duo's system rail (84pt,
            folded and open) and the notch on a landscape iPhone. Applied once here, so screens and
            SplitView size against the inset width. Onboarding is the one exception: it keeps its
            slides clear itself and runs its sand on under the rail, which otherwise showed the
            app's background colour beside the sand, with the clock and battery dark on it. */}
        <View
          style={{
            flex: 1,
            paddingLeft: onboardingShowing ? 0 : insets.left,
            paddingRight: onboardingShowing ? 0 : insets.right,
            backgroundColor: colors.background,
          }}
        >
          {/* The clock and battery follow the app's theme, which Settings can set apart from the
              phone's. On iOS only a screen option can set this, so it is the default for every screen */}
          <Stack screenOptions={{ statusBarStyle: mode === 'dark' ? 'light' : 'dark' }}>
            <Stack.Screen name="index" options={{ headerShown: false }} />
            <Stack.Screen
              name="bible/[bookId]/[chapterNumber]"
              options={{
                headerShown: false,
                animation: 'none', // Disable route animations - PagerView handles swipe animations
              }}
            />
            <Stack.Screen
              name="topics/[topicId]"
              options={{
                headerShown: false,
                animation: 'none',
              }}
            />
            <Stack.Screen name="modal" options={{ presentation: 'modal', title: 'Modal' }} />
            <Stack.Screen
              name="auth"
              options={{
                presentation: authAsDialog ? 'transparentModal' : 'modal',
                animation: authAsDialog ? 'fade' : undefined,
                headerShown: false,
              }}
            />
            <Stack.Screen
              name="bookmarks"
              options={{
                headerShown: false,
              }}
            />
            <Stack.Screen
              name="highlights"
              options={{
                headerShown: false,
              }}
            />
            <Stack.Screen
              name="settings"
              options={{
                headerShown: false,
              }}
            />
            <Stack.Screen
              name="notes"
              options={{
                headerShown: false,
              }}
            />
            <Stack.Screen
              name="help"
              options={{
                headerShown: false,
              }}
            />
            <Stack.Screen
              name="onboarding"
              options={{
                headerShown: false,
                animation: 'fade',
                // The slides are sand-coloured in both themes, so the clock and battery are dark.
                // On iOS only the screen's own option can set this (the StatusBar component can't)
                statusBarStyle: 'dark',
              }}
            />
            <Stack.Screen
              name="manage-downloads"
              options={{
                headerShown: false,
              }}
            />
            <Stack.Screen
              name="unsynced-changes"
              options={{
                headerShown: false,
              }}
            />
            <Stack.Screen
              name="names-of-god"
              options={{
                headerShown: false,
              }}
            />
            <Stack.Screen
              name="plans"
              options={{
                headerShown: false,
              }}
            />
            <Stack.Screen
              name="memorize"
              options={{
                headerShown: false,
              }}
            />
            <Stack.Screen
              name="jesus"
              options={{
                headerShown: false,
              }}
            />
            <Stack.Screen
              name="e2e-auth"
              options={{
                headerShown: false,
                animation: 'none',
              }}
            />
          </Stack>
        </View>
        {/* The app's theme, which Settings can set apart from the phone's */}
        <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
        {upgradeState.mustUpgrade && !upgradeState.dismissed && (
          <UpgradePromptScreen
            currentVersion={upgradeState.currentVersion}
            minVersion={upgradeState.minVersion}
            onDismiss={() => setUpgradeState((prev) => ({ ...prev, dismissed: true }))}
          />
        )}
        {launch !== 'done' && (
          <LaunchAnimation playing={launch === 'playing'} onDone={finishLaunch} />
        )}
      </ThemeProvider>
    </AppErrorBoundary>
  );
}

function PlansOfSignedInAccount({ children }: { children: ReactNode }) {
  const { user, isLoading } = useAuth();
  return (
    <PlanProgressProvider account={user?.id ?? null} signedOut={!isLoading && !user}>
      {children}
    </PlanProgressProvider>
  );
}

/**
 * Root Layout Component
 *
 * Handles:
 * - Theme provider setup (custom + React Navigation)
 * - React Query provider setup
 * - Authentication provider setup
 * - PostHog analytics provider setup
 * - Deep link handling for chapter sharing
 * - Splash screen management
 */
export default function RootLayout() {
  // FoldProvider reports the fold of an open foldable (iPhone Duo) in window points, on a device with a
  // hinge only; DeviceInfoContext splits the reader on it.
  return (
    <FoldProvider>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <BottomSheetModalProvider>
          <I18nProvider>
            <AppPostHogProvider>
              <QueryClientProvider client={queryClient}>
                <AuthProvider>
                  <PlansOfSignedInAccount>
                    <CustomThemeProvider>
                      <DeviceInfoProvider>
                        <OfflineProvider>
                          <ToastProvider>
                            <AudioPlayerProvider
                              engine={audioEngine}
                              // These analytics events are keyed on an
                              // explanation id, which scripture narration (Bible
                              // Brain) does not have. Emitting them only for
                              // explanation tracks keeps the existing funnels
                              // clean; scripture playback needs its own events
                              // before it can be reported.
                              onPlaybackStarted={(track, args) => {
                                if (track.kind !== 'explanation') return;
                                trackAudioPlaybackStarted({
                                  explanationId: track.explanation_id,
                                  explanationType: track.explanation_type,
                                  bookId: track.book_id,
                                  chapterNumber: track.chapter_number,
                                  voice: track.voice,
                                  languageCode: track.language_code,
                                  isResume: args.isResume,
                                  resumePositionSeconds: args.resumePositionSeconds,
                                  ttsProvider: track.tts_provider,
                                });
                              }}
                              onPlaybackPaused={(track, positionSeconds, reason) => {
                                if (track.kind !== 'explanation') return;
                                trackAudioPlaybackPaused({
                                  explanationId: track.explanation_id,
                                  positionSeconds,
                                  durationSeconds: track.duration_seconds,
                                  reason,
                                });
                              }}
                              onPlaybackCompleted={(track) => {
                                // A Bible chapter heard to its end counts toward the Listener badge
                                if (track.kind === 'scripture') {
                                  void recordChapterHeard(track.book_usfm, track.chapter_number);
                                }
                                if (track.kind !== 'explanation') return;
                                trackAudioPlaybackCompleted({
                                  explanationId: track.explanation_id,
                                  durationSeconds: track.duration_seconds,
                                  completedBy: 'natural',
                                });
                              }}
                            >
                              <BottomBarInsetProvider>
                                <RootLayoutInner />
                                <MobileAudioPlayerRoot />
                              </BottomBarInsetProvider>
                            </AudioPlayerProvider>
                          </ToastProvider>
                        </OfflineProvider>
                      </DeviceInfoProvider>
                    </CustomThemeProvider>
                  </PlansOfSignedInAccount>
                </AuthProvider>
              </QueryClientProvider>
            </AppPostHogProvider>
          </I18nProvider>
        </BottomSheetModalProvider>
      </GestureHandlerRootView>
    </FoldProvider>
  );
}
