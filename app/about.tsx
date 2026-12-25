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
 * - Theme-aware styling
 */

import Constants from 'expo-constants';
import * as Haptics from 'expo-haptics';
import { router, Stack } from 'expo-router';
import { useRef } from 'react';
import type { ScrollViewInstance } from 'react-native';
import { Image, Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Card, Chevron, RowCard, text } from '@/components/reading-plans/ui';
import { PageHeader } from '@/components/ui/PageHeader';
import { useTheme } from '@/contexts/ThemeContext';
import {
  fontSizes,
  fontWeights,
  type getColors,
  letterSpacing,
  lineHeights,
  pageSpecs,
  spacing,
} from '@/theme/tokens';

const LEGAL_PAGES = [
  { title: 'Terms of Service', url: 'https://versemate.org/terms' },
  { title: 'Privacy Policy', url: 'https://versemate.org/privacy' },
];

export default function AboutScreen({ startAtEnd = false }: { startAtEnd?: boolean }) {
  const scroller = useRef<ScrollViewInstance>(null);
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = createStyles(colors);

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
          ref={scroller}
          onContentSizeChange={() => {
            if (startAtEnd) scroller.current?.scrollToEnd({ animated: false });
          }}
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
                to understand, deeply accessible, and f to everyone - so more people around the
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

            <Card>
              {LEGAL_PAGES.map((page, i) => (
                <RowCard
                  key={page.title}
                  last={i === LEGAL_PAGES.length - 1}
                  label={page.title}
                  onPress={() => void Linking.openURL(page.url)}
                >
                  <Text style={[text.rowTitle, styles.legalTitle]}>{page.title}</Text>
                  <Chevron />
                </RowCard>
              ))}
            </Card>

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
    legalTitle: { flex: 1, color: colors.textPrimary },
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
