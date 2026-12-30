import * as Haptics from 'expo-haptics';
import { router, Stack } from 'expo-router';
import { PostHogMaskView } from 'posthog-react-native';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  BackHandler,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView, type WebViewNavigation } from 'react-native-webview';
import { PageHeader } from '@/components/ui/PageHeader';
import { useTheme } from '@/contexts/ThemeContext';
import { getAccessToken } from '@/lib/auth/token-storage';
import {
  coachPortal,
  isPortalPage,
  isSignOut,
  opensOutside,
  portalThemeScript,
  sessionCookieScript,
} from '@/lib/coach/portal';
import { fontSizes, fontWeights, type getColors, spacing } from '@/theme/tokens';

type Session = { token: string | null } | undefined;

export default function CoachScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { colors, mode } = useTheme();
  const styles = createStyles(colors);
  // The portal opens in the app's theme; a change while it is open switches it in place (below), so
  // its address, and the page shown, stay as they are
  const [openedIn] = useState(mode);
  const portal = coachPortal(process.env.EXPO_PUBLIC_WEB_URL, {
    allowHttp: __DEV__,
    theme: openedIn,
  });
  const [session, setSession] = useState<Session>(undefined);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const web = useRef<ComponentRef<typeof WebView>>(null);
  const canGoBack = useRef(false);

  useEffect(() => {
    let live = true;
    getAccessToken()
      .catch(() => null)
      .then((token) => {
        if (live) setSession({ token });
      });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    web.current?.injectJavaScript(portalThemeScript(mode));
  }, [mode]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!canGoBack.current || !web.current) return false;
      web.current.goBack();
      return true;
    });
    return () => sub.remove();
  }, []);

  // The header's back arrow steps back through the portal's own pages first, like Android's back
  // button above; from the portal's first page it leaves Coaching.
  const handleBackPress = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (canGoBack.current && web.current) {
      web.current.goBack();
      return;
    }
    router.back();
  };

  const keepInPortal = (request: WebViewNavigation & { isTopFrame?: boolean }) => {
    if (!portal || request.url === 'about:blank') return true;
    if (isPortalPage(request.url, portal.origin)) return true;
    if (request.isTopFrame === false) return request.url.startsWith('https:');
    if (isSignOut(request.url, portal.origin)) return false;
    if (opensOutside(request.url)) Linking.openURL(request.url).catch(() => {});
    return false;
  };

  const retry = () => {
    canGoBack.current = false;
    setFailed(false);
    setAttempt((n) => n + 1);
  };

  const loading = (
    <View style={styles.centered}>
      <ActivityIndicator size="large" color={colors.goldText} testID="coach-portal-loading" />
    </View>
  );

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={[styles.container, { paddingBottom: insets.bottom }]}>
        <PageHeader
          title={t('menu.coaching')}
          onBack={handleBackPress}
          backAccessibilityLabel={t('common.go_back')}
          backTestID="coach-back-button"
        />
        {!portal || failed ? (
          <View style={styles.centered}>
            <Text style={styles.message} testID="coach-portal-error">
              {portal
                ? t('menu.coaching_failed', { url: portal.url.replace(/\?.*$/, '') })
                : t('menu.coaching_unavailable')}
            </Text>
            {portal ? (
              <Pressable onPress={retry} style={styles.retry} testID="coach-portal-retry">
                <Text style={styles.retryLabel}>{t('common.retry')}</Text>
              </Pressable>
            ) : null}
          </View>
        ) : session === undefined ? (
          loading
        ) : (
          <PostHogMaskView style={styles.web}>
            <WebView
              key={attempt}
              ref={web}
              testID="coach-portal"
              source={{ uri: portal.url }}
              incognito
              injectedJavaScriptBeforeContentLoaded={
                session.token ? sessionCookieScript(session.token, portal.origin) : undefined
              }
              onShouldStartLoadWithRequest={keepInPortal}
              onNavigationStateChange={(state) => {
                canGoBack.current = state.canGoBack;
              }}
              setSupportMultipleWindows={false}
              startInLoadingState
              renderLoading={() => loading}
              onError={() => setFailed(true)}
              style={styles.web}
            />
          </PostHogMaskView>
        )}
      </View>
    </>
  );
}

const createStyles = (colors: ReturnType<typeof getColors>) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    web: {
      flex: 1,
      backgroundColor: colors.background,
    },
    centered: {
      flex: 1,
      backgroundColor: colors.background,
      alignItems: 'center',
      justifyContent: 'center',
      padding: spacing.xl,
      gap: spacing.lg,
    },
    message: {
      fontSize: fontSizes.body,
      color: colors.textSecondary,
      textAlign: 'center',
    },
    retry: {
      paddingVertical: spacing.sm,
      paddingHorizontal: spacing.lg,
    },
    retryLabel: {
      fontSize: fontSizes.body,
      fontWeight: fontWeights.semibold,
      color: colors.goldText,
    },
  });
