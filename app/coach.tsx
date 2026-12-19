import * as Haptics from 'expo-haptics';
import { router, Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView, type WebViewNavigation } from 'react-native-webview';
import { PageHeader } from '@/components/ui/PageHeader';
import { useTheme } from '@/contexts/ThemeContext';
import { getAccessToken } from '@/lib/auth/token-storage';
import { coachPortal, isPortalUrl, sessionCookieScript } from '@/lib/coach/portal';
import { fontSizes, type getColors, spacing } from '@/theme/tokens';

type Session = { token: string | null } | undefined;

export default function CoachScreen() {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = createStyles(colors);
  const portal = coachPortal(process.env.EXPO_PUBLIC_WEB_URL);
  const [session, setSession] = useState<Session>(undefined);
  const [failed, setFailed] = useState(false);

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

  const handleBackPress = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.back();
  };

  const keepInPortal = (request: WebViewNavigation & { isTopFrame?: boolean }) => {
    if (!portal || request.isTopFrame === false || request.url === 'about:blank') return true;
    if (isPortalUrl(request.url, portal.origin)) return true;
    Linking.openURL(request.url).catch(() => {});
    return false;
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
          title="Coaching"
          onBack={handleBackPress}
          backAccessibilityLabel="Go back"
          backTestID="coach-back-button"
        />
        {!portal || failed ? (
          <View style={styles.centered}>
            <Text style={styles.message} testID="coach-portal-error">
              Could not open the coaching portal.
              {portal ? ` Visit ${portal.url.replace(/\?.*$/, '')} in your browser.` : ''}
            </Text>
          </View>
        ) : session === undefined ? (
          loading
        ) : (
          <WebView
            testID="coach-portal"
            source={{ uri: portal.url }}
            incognito
            injectedJavaScriptBeforeContentLoaded={
              session.token ? sessionCookieScript(session.token, portal.origin) : undefined
            }
            onShouldStartLoadWithRequest={keepInPortal}
            setSupportMultipleWindows={false}
            startInLoadingState
            renderLoading={() => loading}
            onError={() => setFailed(true)}
            style={styles.web}
          />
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
    },
    message: {
      fontSize: fontSizes.body,
      color: colors.textSecondary,
      textAlign: 'center',
    },
  });
