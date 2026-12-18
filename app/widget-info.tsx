/**
 * Widget setup / install instructions (GH-265).
 *
 * Discovery is settings-only (no push, no onboarding nag). This screen
 * explains how to add the Verse-of-the-Day home-screen widget per platform.
 *
 * NOTE: the Android programmatic pin-request (AppWidgetManager
 * .requestPinAppWidget, D-35) is intentionally NOT implemented. The
 * react-native-android-widget dependency (v0.20.x) exposes no pin-request API
 * (no requestPinAppWidget / requestWidgetPin), so wiring it would require a
 * custom native module. Until that module exists, both platforms show manual
 * instructions. See GH-265 R-008.
 */
import { router, Stack } from 'expo-router';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '@/components/ui/Icon';
import { PageHeader } from '@/components/ui/PageHeader';
import { SectionLabel } from '@/components/ui/SectionLabel';
import { useTheme } from '@/contexts/ThemeContext';
import {
  fontSizes,
  fontWeights,
  iconSizes,
  lineHeights,
  pageSpecs,
  radii,
  spacing,
} from '@/theme/tokens';

const IOS_STEPS = [
  'Touch and hold an empty area of your Home Screen until the apps jiggle.',
  'Tap the "+" (Edit / Add Widget) button in the top corner.',
  'Search for "VerseMate" and pick the Verse of the Day widget.',
  'Choose a size and tap "Add Widget", then "Done".',
];

const ANDROID_STEPS = [
  'Touch and hold an empty area of your Home Screen.',
  'Tap "Widgets".',
  'Find "VerseMate" and the Verse of the Day widget.',
  'Touch and hold it, then drag it to your Home Screen.',
];

export default function WidgetInfoScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const steps = Platform.OS === 'ios' ? IOS_STEPS : ANDROID_STEPS;

  return (
    // The same surface as Settings, the page this one opens from
    <View style={[styles.container, { backgroundColor: colors.backgroundPage }]}>
      <Stack.Screen options={{ headerShown: false }} />
      {/* The app's own page header (arrow, centred title, hairline), as on every menu page */}
      <PageHeader
        title="Home Screen Widget"
        onBack={() => router.back()}
        backAccessibilityLabel="Go back"
        backTestID="widget-info-back-button"
      />
      <ScrollView
        style={styles.container}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + pageSpecs.sectionGap },
        ]}
        testID="widget-info-screen"
      >
        <View style={styles.hero}>
          <Icon name="calendar-outline" size={iconSizes.dialog} color={colors.goldText} />
          <Text style={[styles.title, { color: colors.textPrimary }]}>Verse of the Day</Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            A fresh verse on your home screen each day. Tap it to open the passage in VerseMate.
          </Text>
        </View>

        <SectionLabel>How to add it</SectionLabel>
        {steps.map((step, i) => (
          <View key={step} style={styles.step}>
            {/* A number in a grey circle: gold is kept for what can be tapped */}
            <View style={[styles.stepNumber, { backgroundColor: colors.control }]}>
              <Text style={[styles.stepNumberText, { color: colors.textPrimary }]}>{i + 1}</Text>
            </View>
            <Text style={[styles.stepText, { color: colors.textPrimary }]}>{step}</Text>
          </View>
        ))}

        <Text style={[styles.footnote, { color: colors.textSecondary }]}>
          The widget shows the verse in your preferred translation and refreshes automatically each
          day.
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: {
    paddingHorizontal: pageSpecs.sidePadding,
    paddingTop: pageSpecs.topGap,
  },
  hero: { alignItems: 'center', gap: spacing.sm, marginBottom: pageSpecs.sectionGap },
  title: { fontSize: fontSizes.heading2, fontWeight: fontWeights.semibold },
  subtitle: { fontSize: fontSizes.body, textAlign: 'center', lineHeight: lineHeights.body },
  step: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    paddingVertical: spacing.sm,
  },
  stepNumber: {
    width: 26,
    height: 26,
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumberText: { fontSize: fontSizes.bodySmall, fontWeight: fontWeights.semibold },
  stepText: { flex: 1, fontSize: fontSizes.body, lineHeight: lineHeights.body },
  footnote: {
    fontSize: fontSizes.bodySmall,
    marginTop: spacing.lg,
    lineHeight: lineHeights.bodySmall,
  },
});
