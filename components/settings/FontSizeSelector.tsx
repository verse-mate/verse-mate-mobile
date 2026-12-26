/**
 * Font Size Selector Component
 *
 * Provides a UI for adjusting Bible text font size with minus/plus buttons
 * and a visual size indicator. No external dependencies — uses only
 * React Native built-ins.
 *
 * Follows the same section pattern as ThemeSelector.
 * Persists preference via useFontSize hook (AsyncStorage).
 */

import * as Haptics from 'expo-haptics';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { Icon } from '@/components/ui/Icon';
import { SectionLabel } from '@/components/ui/SectionLabel';
import { Tappable } from '@/components/ui/Tappable';
import { useTheme } from '@/contexts/ThemeContext';
import { useFontSize } from '@/hooks/bible/use-font-size';
import {
  fontSizes,
  fontWeights,
  type getColors,
  iconSizes,
  interaction,
  pageSpecs,
  radii,
  spacing,
} from '@/theme/tokens';

export function FontSizeSelector() {
  const { colors } = useTheme();
  const { fontSize, setFontSize, minFontSize, maxFontSize } = useFontSize();
  const styles = createStyles(colors);

  const handleChange = async (delta: number) => {
    const next = fontSize + delta;
    if (next >= minFontSize && next <= maxFontSize) {
      if (Platform.OS !== 'web') {
        await Haptics.selectionAsync();
      }
      await setFontSize(next);
    }
  };

  // Visual indicator width (0-100%)
  const progress = ((fontSize - minFontSize) / (maxFontSize - minFontSize)) * 100;

  return (
    <View style={styles.section}>
      <SectionLabel>Display</SectionLabel>
      <View style={styles.container}>
        <View style={styles.headerRow}>
          <Text style={styles.label}>Font size</Text>
          <Text style={styles.valueText}>{fontSize}px</Text>
        </View>

        <View style={styles.controlRow}>
          <Tappable
            onPress={() => handleChange(-1)}
            testID="font-size-decrease"
            accessibilityRole="button"
            accessibilityLabel="Decrease font size"
            disabled={fontSize <= minFontSize}
            style={styles.buttonArea}
          >
            <View style={[styles.button, fontSize <= minFontSize && styles.buttonDisabled]}>
              <Icon
                name="remove"
                size={iconSizes.control}
                color={fontSize <= minFontSize ? colors.textDisabled : colors.textPrimary}
              />
            </View>
          </Tappable>

          <View style={styles.trackContainer}>
            <View style={styles.track}>
              <View style={[styles.trackFill, { width: `${progress}%` }]} />
            </View>
          </View>

          <Tappable
            onPress={() => handleChange(1)}
            testID="font-size-increase"
            accessibilityRole="button"
            accessibilityLabel="Increase font size"
            disabled={fontSize >= maxFontSize}
            style={styles.buttonArea}
          >
            <View style={[styles.button, fontSize >= maxFontSize && styles.buttonDisabled]}>
              <Icon
                name="add"
                size={20}
                color={fontSize >= maxFontSize ? colors.textDisabled : colors.textPrimary}
              />
            </View>
          </Tappable>
        </View>

        <View style={styles.rangeLabels}>
          <Text style={styles.rangeText}>Small</Text>
          <Text style={styles.rangeText}>Large</Text>
        </View>
      </View>
    </View>
  );
}

const BUTTON_CIRCLE = 36;

const createStyles = (colors: ReturnType<typeof getColors>) =>
  StyleSheet.create({
    section: {
      paddingHorizontal: pageSpecs.sidePadding,
      marginBottom: pageSpecs.sectionGap,
    },
    container: {
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.borderSecondary,
      borderRadius: radii.lg,
      padding: pageSpecs.boxPadding,
    },
    headerRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: spacing.md,
    },
    label: {
      fontSize: fontSizes.body,
      fontWeight: fontWeights.regular,
      color: colors.textPrimary,
    },
    // Supporting text beside a row title: 14, like every other row on the page
    valueText: {
      fontSize: fontSizes.bodySmall,
      color: colors.textSecondary,
    },
    controlRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
    },
    buttonArea: {
      width: interaction.minTapSize,
      height: interaction.minTapSize,
      margin: (BUTTON_CIRCLE - interaction.minTapSize) / 2,
      alignItems: 'center',
      justifyContent: 'center',
    },
    button: {
      width: BUTTON_CIRCLE,
      height: BUTTON_CIRCLE,
      borderRadius: radii.full,
      backgroundColor: colors.control,
      alignItems: 'center',
      justifyContent: 'center',
    },
    buttonDisabled: {
      opacity: interaction.disabledOpacity,
    },
    trackContainer: {
      flex: 1,
      height: 36,
      justifyContent: 'center',
    },
    track: {
      height: 6,
      backgroundColor: colors.control,
      borderRadius: radii.full,
      overflow: 'hidden',
    },
    trackFill: {
      height: '100%',
      backgroundColor: colors.gold,
      borderRadius: radii.full,
    },
    rangeLabels: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginTop: spacing.sm,
    },
    rangeText: {
      fontSize: fontSizes.caption,
      color: colors.textTertiary,
    },
  });
