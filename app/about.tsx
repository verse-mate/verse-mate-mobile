/**
 * About Screen
 *
 * Displays information about VerseMate's mission, values, and team.
 * Two-section scrollable layout with hero images and descriptive content.
 *
 * Features:
 * - Header with back navigation
 * - Hero images with mission statements
 * - Scrollable content sections
 * - Links to the terms and the privacy policy
 * - Theme-aware styling
 */

import Constants from 'expo-constants';
import * as Haptics from 'expo-haptics';
import { router, Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Card, Chevron, RowCard, text } from '@/components/reading-plans/ui';
import { PageHeader } from '@/components/ui/PageHeader';
import { useTheme } from '@/contexts/ThemeContext';
import { FEATURES, useFeature } from '@/hooks/features/use-feature';
import { PRIVACY_URL, TERMS_URL } from '@/lib/comments/rules';
import {
  fontSizes,
  fontWeights,
  type getColors,
  letterSpacing,
  lineHeights,
  pageSpecs,
  spacing,
} from '@/theme/tokens';
import { openLink } from '@/utils/open-link';

export default function AboutScreen() {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = createStyles(colors);
  const hasComments = useFeature(FEATURES.planComments);

  const handleBackPress = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.back();
  };

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={styles.container}>
        {/* Header */}
        <PageHeader
          title="About"
          onBack={handleBackPress}
          backAccessibilityLabel="Go back"
          backTestID="about-back-button"
        />

        {/* Content */}
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={[
            styles.contentContainer,
            { paddingBottom: insets.bottom + spacing.xl },
          ]}
          showsVerticalScrollIndicator={false}
        >
          {/* Section 1: Built by Believers */}
          <View style={[styles.section, styles.sectionFirst]}>
            <Image
              source={require('@/assets/images/about-hero-1.jpg')}
              style={styles.heroImage}
              resizeMode="cover"
            />
            <View style={styles.textContainer}>
              <Text style={styles.heading}>Built by Believers.{'\n'}Guided by the Word.</Text>
              <Text style={styles.body}>
                Versemate is a nonprofit organization on a mission to make the Bible easier to
                understand, study, and love - for everyone, everywhere.{'\n\n'}We are developers,
                translators, and believers from around the world, united by one calling: to help
                more people connect with God through His Word.{'\n\n'}To make the Word of God easy
                to understand, deeply accessible, and free to everyone - so more people around the
                world can encounter Scripture, grow in faith, and walk closer with Christ.
              </Text>
            </View>
          </View>

          {/* Section 2: Illuminating God's Word */}
          <View style={styles.section}>
            <Image
              source={require('@/assets/images/about-hero-2.jpg')}
              style={styles.heroImage}
              resizeMode="cover"
            />
            <View style={styles.textContainer}>
              <Text style={styles.heading}>Illuminating God&apos;s Word for Everyone</Text>
              <Text style={styles.body}>
                We believe the Bible isn&apos;t just for scholars or clergy - it&apos;s for
                everyone. Whether you&apos;re discovering Scripture for the first time or leading a
                study group, Versemate helps illuminate God&apos;s Word for real understanding and
                lasting transformation.
              </Text>
            </View>

            {hasComments ? (
              <Card>
                <PageRow page="terms" url={TERMS_URL} />
                <PageRow page="privacy" url={PRIVACY_URL} last />
              </Card>
            ) : null}

            {/* Version */}
            <Text style={styles.version}>Version {Constants.expoConfig?.version || '0.1.1'}</Text>

            {/* Team Signatures - Easter Egg */}
            <Text style={styles.signatures}>SB · AC · AM · AZ · SZ · VB · VK · VK · AT</Text>
          </View>
        </ScrollView>
      </View>
    </>
  );
}

function PageRow({ page, url, last }: { page: 'terms' | 'privacy'; url: string; last?: boolean }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const title = t(`comments.agreement.${page}`);
  return (
    <RowCard
      last={last}
      role="link"
      label={`${title}, ${t('comments.opensInBrowser')}`}
      onPress={() => void openLink(url)}
      testID={`about-${page}`}
    >
      <Text style={[text.rowTitle, { flex: 1, color: colors.textPrimary }]}>{title}</Text>
      <Chevron />
    </RowCard>
  );
}

const createStyles = (colors: ReturnType<typeof getColors>) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    scrollView: {
      flex: 1,
      backgroundColor: colors.background,
    },
    contentContainer: {
      flexGrow: 1,
    },
    section: {
      backgroundColor: colors.background,
      paddingHorizontal: pageSpecs.sidePadding,
      paddingVertical: 32,
      gap: 32,
    },
    // The first section starts where every page starts under its header
    sectionFirst: {
      paddingTop: pageSpecs.topGap,
    },
    heroImage: {
      width: '100%',
      height: pageSpecs.heroImageHeight,
      borderRadius: pageSpecs.heroImageRadius,
    },
    textContainer: {
      gap: 16,
    },
    heading: {
      fontSize: fontSizes.displayMedium,
      fontWeight: fontWeights.semibold,
      color: colors.textPrimary,
      lineHeight: lineHeights.displayMedium,
    },
    body: {
      fontSize: fontSizes.body,
      fontWeight: fontWeights.regular,
      color: colors.textSecondary,
      lineHeight: lineHeights.body,
    },
    version: {
      fontSize: fontSizes.bodySmall,
      fontWeight: fontWeights.regular,
      color: colors.textTertiary,
      textAlign: 'center',
      marginTop: 32,
    },
    signatures: {
      fontSize: fontSizes.bodySmall,
      fontWeight: fontWeights.regular,
      color: colors.textTertiary,
      textAlign: 'center',
      marginTop: 16,
      letterSpacing: letterSpacing.eyebrow,
    },
  });
