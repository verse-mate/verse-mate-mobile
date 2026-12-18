/**
 * Giving Screen
 *
 * Displays the VerseMate mission and a donation menu for supporting the project.
 * Replaces the prior contact-form flow with an app-style donation UI that mirrors
 * the web prototype's "Warm Mission" design approved via /design-shotgun.
 *
 * Features:
 * - Header with back navigation
 * - Mission block laid out like About: rounded picture, section label, heading and body
 * - Monthly / One-time cadence toggle
 * - Preset donation amount chips ($10 / $25 / $50 / $100 / $250 / $500)
 * - Custom amount input
 * - Dynamic "Give $X" CTA that composes a prefilled mailto with amount + cadence
 * - Trust badges (501(c)(3), Secure)
 * - Theme-aware styling, haptics on interactions
 *
 * Layout follows About: a rounded picture, then heading and text on the page,
 * 32 between blocks. Section labels are the app's `SectionLabel`.
 */

import * as Haptics from 'expo-haptics';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '@/components/ui/Icon';
import { InlineInput } from '@/components/ui/InlineInput';
import { PageHeader } from '@/components/ui/PageHeader';
import { SectionLabel } from '@/components/ui/SectionLabel';
import { SwitcherIndicator, SwitcherLabel, useSwitcherSlide } from '@/components/ui/SwitcherSlide';
import { Tappable } from '@/components/ui/Tappable';
import { useTheme } from '@/contexts/ThemeContext';
import { useToast } from '@/contexts/ToastContext';
import { useInputFocus } from '@/hooks/use-input-focus';
import {
  controlSpecs,
  fieldSurfaceOf,
  fontSizes,
  fontWeights,
  type getColors,
  iconSizes,
  interaction,
  labelWeightOf,
  pageSpecs,
  pillSpecs,
  spacing,
  typography,
} from '@/theme/tokens';

type Cadence = 'monthly' | 'once';

const PRESETS = [10, 25, 50, 100, 250, 500] as const;

export default function GivingScreen() {
  const { showToast } = useToast();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const amountFocus = useInputFocus();
  const styles = createStyles(colors);

  const [cadence, setCadence] = useState<Cadence>('monthly');
  // The gold pill slides between Monthly and One-time
  const cadenceSlide = useSwitcherSlide(cadence === 'monthly' ? 0 : 1, 2);
  const [selectedAmount, setSelectedAmount] = useState<number>(25);
  const [customAmount, setCustomAmount] = useState<string>('');

  const effectiveAmount = customAmount
    ? Math.max(1, Number.parseInt(customAmount.replace(/\D/g, ''), 10) || 0)
    : selectedAmount;

  const handleBackPress = async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.back();
  };

  const handleCadenceSelect = async (next: Cadence) => {
    if (next === cadence) return;
    await Haptics.selectionAsync();
    setCadence(next);
  };

  const handlePresetSelect = async (amount: number) => {
    await Haptics.selectionAsync();
    setSelectedAmount(amount);
    setCustomAmount('');
  };

  const handleDonate = async () => {
    if (effectiveAmount < 1) {
      showToast('Please choose a preset amount or enter a custom amount greater than $0.', {
        kind: 'error',
      });
      return;
    }

    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    const cadenceLabel = cadence === 'monthly' ? 'Monthly' : 'One-time';
    const subject = encodeURIComponent(`${cadenceLabel} donation — $${effectiveAmount}`);
    const bodyText = [
      'Hi VerseMate Team,',
      '',
      `I'd like to give $${effectiveAmount} ${
        cadence === 'monthly' ? 'monthly' : 'as a one-time gift'
      } to support VerseMate.`,
      '',
      'Please send me the next steps to complete this donation.',
      '',
      'Thank you,',
    ].join('\n');
    const body = encodeURIComponent(bodyText);
    const mailtoUrl = `mailto:info@versemate.org?subject=${subject}&body=${body}`;

    try {
      const canOpen = await Linking.canOpenURL(mailtoUrl);
      if (canOpen) {
        await Linking.openURL(mailtoUrl);
      } else {
        showToast('Unable to open email app. Please email us directly at info@versemate.org', {
          kind: 'error',
        });
      }
    } catch (error) {
      console.error('Error opening email:', error);
      showToast('Unable to open email app. Please email us directly at info@versemate.org', {
        kind: 'error',
      });
    }
  };

  const cadenceLabel = cadence === 'monthly' ? ' / month' : '';

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={0}
      >
        {/* Header */}
        <PageHeader
          title="Giving"
          onBack={handleBackPress}
          backAccessibilityLabel="Go back"
          backTestID="giving-back-button"
        />

        {/* Content */}
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={[
            styles.contentContainer,
            { paddingBottom: insets.bottom + spacing.xl },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Mission: the same picture, heading and text block as About */}
          <View style={[styles.section, styles.sectionFirst]}>
            <Image
              source={require('@/assets/images/giving-hero.jpg')}
              style={styles.heroImage}
              resizeMode="cover"
            />
            <View style={styles.textContainer}>
              <View>
                <SectionLabel>Support VerseMate</SectionLabel>
                <Text style={styles.heading}>
                  Help People Everywhere Engage with God&apos;s Word
                </Text>
              </View>
              <Text style={styles.body}>
                Your generosity helps us create resources and tools that make Scripture clear and
                accessible to people worldwide. Every gift you give makes a direct impact—whether
                it&apos;s supporting the translation of content, improving our technology, or
                helping us reach new communities with the truth of God&apos;s Word.{'\n\n'}Through
                your partnership, VerseMate can continue developing simple, powerful tools that
                guide people not only to read the Bible, but to truly understand and apply it in
                their daily lives.
              </Text>
            </View>
          </View>

          {/* Donation menu */}
          <View style={styles.section}>
            <View style={styles.textContainer}>
              <View>
                <SectionLabel>Give today</SectionLabel>
                <Text style={styles.heading}>Give the Word to the world.</Text>
              </View>
              <Text style={styles.body}>
                Every gift keeps Scripture free, clear, and accessible for everyone, everywhere.
              </Text>
            </View>

            <View style={styles.form}>
              {/* Cadence toggle */}
              <View style={styles.cadenceToggle} accessibilityRole="tablist">
                <SwitcherIndicator slide={cadenceSlide} color={colors.gold} />
                {(['monthly', 'once'] as const).map((c, index) => {
                  const active = cadence === c;
                  return (
                    <Tappable
                      key={c}
                      onPress={() => handleCadenceSelect(c)}
                      onLayout={cadenceSlide.onTabLayout(index)}
                      style={[
                        styles.cadenceButton,
                        active && !cadenceSlide.ready && styles.cadenceButtonActive,
                      ]}
                      accessibilityRole="tab"
                      accessibilityState={{ selected: active }}
                      accessibilityLabel={
                        c === 'monthly' ? 'Monthly donation' : 'One-time donation'
                      }
                      testID={`giving-cadence-${c}`}
                    >
                      <SwitcherLabel
                        slide={cadenceSlide}
                        index={index}
                        activeColor={colors.onGold}
                        inactiveColor={colors.textPrimary}
                        style={[styles.cadenceButtonText, active && styles.cadenceButtonTextActive]}
                      >
                        {c === 'monthly' ? 'Monthly' : 'One-time'}
                      </SwitcherLabel>
                    </Tappable>
                  );
                })}
              </View>

              {/* Preset amount chips — 3x2 grid */}
              <View style={styles.presetGrid}>
                {PRESETS.map((amount) => {
                  const selected = !customAmount && amount === selectedAmount;
                  return (
                    <Tappable
                      key={amount}
                      onPress={() => handlePresetSelect(amount)}
                      style={[styles.presetChip, selected && styles.presetChipSelected]}
                      accessibilityRole="button"
                      accessibilityLabel={`Donate $${amount}`}
                      accessibilityState={{ selected }}
                      testID={`giving-preset-${amount}`}
                    >
                      <Text
                        style={[styles.presetChipText, selected && styles.presetChipTextSelected]}
                      >
                        ${amount}
                      </Text>
                    </Tappable>
                  );
                })}
              </View>

              {/* Custom amount input */}
              <View style={[styles.customAmountContainer, amountFocus.focusStyle]}>
                <Text style={styles.customAmountPrefix}>$</Text>
                <InlineInput
                  style={styles.customAmountInput}
                  value={customAmount}
                  onChangeText={(v) => setCustomAmount(v.replace(/\D/g, ''))}
                  placeholder="Other amount"
                  placeholderTextColor={colors.textTertiary}
                  keyboardType="number-pad"
                  inputMode="numeric"
                  maxLength={6}
                  accessibilityLabel="Custom donation amount"
                  testID="giving-custom-amount"
                  returnKeyType="done"
                  {...amountFocus.inputProps}
                />
              </View>

              {/* CTA — dynamic amount + cadence */}
              <Pressable
                style={({ pressed }) => [styles.cta, pressed && styles.ctaPressed]}
                onPress={handleDonate}
                accessibilityRole="button"
                accessibilityLabel={`Give $${effectiveAmount}${cadenceLabel}`}
                testID="giving-submit-button"
              >
                <Icon name="heart" size={iconSizes.control} color={colors.onGold} />
                <Text style={styles.ctaText}>
                  Give ${effectiveAmount}
                  {cadenceLabel}
                </Text>
              </Pressable>
            </View>

            {/* Trust badges */}
            <View style={styles.trustBadges}>
              <View style={styles.trustBadge}>
                <Icon
                  name="shield-checkmark-outline"
                  size={iconSizes.small}
                  color={colors.textSecondary}
                />
                <Text style={styles.trustBadgeText}>501(c)(3)</Text>
              </View>
              <View style={styles.trustBadge}>
                <Icon
                  name="lock-closed-outline"
                  size={iconSizes.small}
                  color={colors.textSecondary}
                />
                <Text style={styles.trustBadgeText}>Secure</Text>
              </View>
            </View>

            {/* Footer note */}
            <Text style={styles.footerNote}>
              Tap “Give” and our team will follow up with a secure donation link. Your gift is
              tax-deductible.
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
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

    // Sections: the same layout as About (picture, heading, text), 32 between blocks
    section: {
      paddingHorizontal: pageSpecs.sidePadding,
      paddingVertical: pageSpecs.sectionGap,
      gap: pageSpecs.sectionGap,
    },
    // The first section starts where every page starts under its header
    sectionFirst: {
      paddingTop: pageSpecs.topGap,
      paddingBottom: 0,
    },
    heroImage: {
      width: '100%',
      height: pageSpecs.heroImageHeight,
      borderRadius: pageSpecs.heroImageRadius,
    },
    textContainer: {
      gap: spacing.lg,
    },
    heading: {
      ...typography.display,
      color: colors.textPrimary,
    },
    body: {
      ...typography.body,
      color: colors.textSecondary,
    },

    // The giving controls: 12 between them, like any stack of buttons
    form: {
      gap: controlSpecs.gap,
    },

    // Cadence toggle: a two-way tab switcher
    cadenceToggle: {
      flexDirection: 'row',
      gap: pillSpecs.switcher.inset,
      height: pillSpecs.switcher.height,
      padding: pillSpecs.switcher.inset,
      backgroundColor: colors.control,
      borderRadius: pillSpecs.radius,
      marginBottom: spacing.xs,
    },
    cadenceButton: {
      flex: 1,
      height: pillSpecs.switcher.tabHeight,
      borderRadius: pillSpecs.radius,
      alignItems: 'center',
      justifyContent: 'center',
    },
    cadenceButtonActive: {
      backgroundColor: colors.gold,
    },
    cadenceButtonText: {
      fontSize: pillSpecs.switcher.labelFontSize,
      fontWeight: labelWeightOf(colors),
      color: colors.textPrimary,
    },
    cadenceButtonTextActive: {
      color: colors.onGold,
      fontWeight: fontWeights.onGold,
    },

    // Preset grid (3 columns x 2 rows): each amount is a standard button,
    // secondary until it is picked, then primary
    presetGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: controlSpecs.gap,
    },
    presetChip: {
      flexGrow: 1,
      flexBasis: '30%',
      minHeight: controlSpecs.height,
      borderRadius: controlSpecs.radius,
      backgroundColor: colors.control,
      alignItems: 'center',
      justifyContent: 'center',
    },
    presetChipSelected: {
      backgroundColor: colors.gold,
    },
    presetChipText: {
      fontSize: controlSpecs.labelFontSize,
      fontWeight: controlSpecs.labelFontWeight,
      color: colors.textPrimary,
    },
    presetChipTextSelected: {
      color: colors.onGold,
      fontWeight: fontWeights.onGold,
    },

    // Custom amount: the app's standard input
    customAmountContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      borderWidth: 1,
      borderColor: colors.borderSecondary,
      borderRadius: controlSpecs.radius,
      height: controlSpecs.height,
      paddingHorizontal: spacing.lg,
      gap: spacing.sm,
      ...fieldSurfaceOf(colors, colors.card),
    },
    customAmountPrefix: {
      fontSize: fontSizes.body,
      color: colors.textSecondary,
    },
    // Fills the field's height so the amount sits on the same line as the "$"
    customAmountInput: {
      fontSize: fontSizes.body,
      color: colors.textPrimary,
    },

    // CTA: the standard primary button
    cta: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: colors.gold,
      borderRadius: controlSpecs.radius,
      minHeight: controlSpecs.height,
      marginTop: spacing.xs,
    },
    ctaPressed: {
      opacity: interaction.pressedOpacity,
    },
    ctaText: {
      fontSize: controlSpecs.labelFontSize,
      fontWeight: fontWeights.onGold,
      color: colors.onGold,
    },

    // Trust badges
    trustBadges: {
      flexDirection: 'row',
      justifyContent: 'center',
      gap: spacing.xxl,
    },
    trustBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    trustBadgeText: {
      ...typography.label,
      color: colors.textSecondary,
    },

    // Footer note
    // Supporting text: 14, grey, like everywhere else
    footerNote: {
      ...typography.label,
      color: colors.textSecondary,
      textAlign: 'center',
    },
  });
