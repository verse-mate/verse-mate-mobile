import * as Linking from 'expo-linking';
import { useEffect } from 'react';
import { AccessibilityInfo, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '@/contexts/ThemeContext';
import { AnalyticsEvent, analytics } from '@/lib/analytics';
import { controlSpecs, fontWeights, radii } from '@/theme/tokens';

const APPLE_STORE_ID = '6756897180';

const ANDROID_STORE_URL = 'https://play.google.com/store/apps/details?id=org.versemate.app';
const IOS_STORE_URL = `https://apps.apple.com/app/id${APPLE_STORE_ID}`;

interface UpgradePromptScreenProps {
  currentVersion: string;
  minVersion: string;
  onDismiss: () => void;
}

export function UpgradePromptScreen({
  currentVersion,
  minVersion,
  onDismiss,
}: UpgradePromptScreenProps) {
  const { colors, spacing, typography } = useTheme();
  const insets = useSafeAreaInsets();

  useEffect(() => {
    analytics.track(AnalyticsEvent.UPGRADE_PROMPT_SHOWN, { currentVersion, minVersion });
    AccessibilityInfo.announceForAccessibility(
      'An update is available for Verse Mate. Tap Update Now to upgrade or Maybe Later to continue.'
    );
  }, [currentVersion, minVersion]);

  const handleUpdateNow = () => {
    analytics.track(AnalyticsEvent.UPGRADE_PROMPT_CTA_TAPPED, {
      platform: Platform.OS === 'ios' ? 'ios' : 'android',
    });
    const url = Platform.OS === 'ios' ? IOS_STORE_URL : ANDROID_STORE_URL;
    Linking.openURL(url);
  };

  const handleMaybeLater = () => {
    analytics.track(AnalyticsEvent.UPGRADE_PROMPT_DISMISSED, { currentVersion, minVersion });
    onDismiss();
  };

  const styles = StyleSheet.create({
    overlay: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: colors.backdrop,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: spacing.lg,
    },
    card: {
      backgroundColor: colors.backgroundElevated,
      borderRadius: radii.lg,
      padding: spacing.xl,
      width: '100%',
      maxWidth: 380,
      paddingBottom: insets.bottom > 0 ? insets.bottom + spacing.md : spacing.xl,
    },
    title: {
      ...typography.heading,
      color: colors.textPrimary,
      marginBottom: spacing.sm,
    },
    body: {
      ...typography.body,
      color: colors.textSecondary,
      marginBottom: spacing.xl,
    },
    ctaButton: {
      backgroundColor: colors.gold,
      borderRadius: controlSpecs.radius,
      minHeight: controlSpecs.height,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: controlSpecs.gap,
    },
    ctaText: {
      ...typography.body,
      fontSize: controlSpecs.labelFontSize,
      fontWeight: fontWeights.onGold,
      color: colors.onGold,
    },
    dismissButton: {
      minHeight: controlSpecs.height,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dismissText: {
      ...typography.body,
      color: colors.textSecondary,
    },
  });

  return (
    <View style={styles.overlay} testID="upgrade-prompt-overlay">
      <View style={styles.card} testID="upgrade-prompt-card">
        <Text style={styles.title} testID="upgrade-prompt-title">
          Update Available
        </Text>
        <Text style={styles.body} testID="upgrade-prompt-body">
          A new version of Verse Mate is required to continue. Please update to the latest version
          to keep enjoying the app.
        </Text>
        <Pressable
          style={styles.ctaButton}
          onPress={handleUpdateNow}
          accessibilityLabel="Update Now"
          accessibilityRole="button"
          testID="upgrade-prompt-update-now"
        >
          <Text style={styles.ctaText}>Update Now</Text>
        </Pressable>
        <Pressable
          style={styles.dismissButton}
          onPress={handleMaybeLater}
          accessibilityLabel="Maybe Later, skip upgrade"
          accessibilityRole="button"
          testID="upgrade-prompt-maybe-later"
        >
          <Text style={styles.dismissText}>Maybe Later</Text>
        </Pressable>
      </View>
    </View>
  );
}
