/**
 * Theme Selector Component
 *
 * Provides a UI for selecting theme preference (Auto/Light/Dark).
 * Follows the same UI pattern as Bible Version picker in settings screen.
 */

import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { Icon, type IconName } from '@/components/ui/Icon';
import { SectionLabel } from '@/components/ui/SectionLabel';
import { Tappable } from '@/components/ui/Tappable';
import type { ThemePreference } from '@/contexts/ThemeContext';
import { useTheme } from '@/contexts/ThemeContext';
import {
  controlSpecs,
  fieldSurfaceOf,
  fontSizes,
  fontWeights,
  iconSizes,
  iconSpecs,
  pageSpecs,
  radii,
  spacing,
} from '@/theme/tokens';

// ============================================================================
// Types
// ============================================================================

interface ThemeOption {
  value: ThemePreference;
  label: string;
  description: string;
  /** Shown before the label, in the field and in the list */
  icon: IconName;
}

// ============================================================================
// Constants
// ============================================================================

const themeOptions: ThemeOption[] = [
  {
    value: 'auto',
    label: 'Auto (Follow System)',
    description: 'Matches your device settings',
    icon: 'theme-auto-outline',
  },
  {
    value: 'sunrise_sunset',
    label: 'Auto (Sunrise / Sunset)',
    description: 'Switch based on your location',
    icon: 'sunrise-outline',
  },
  {
    value: 'ambient',
    label: 'Auto (Ambient Light)',
    description: 'Switch based on light levels',
    icon: 'theme-ambient-outline',
  },
  {
    value: 'light',
    label: 'Light',
    description: 'Always use light theme',
    icon: 'sunny-outline',
  },
  {
    value: 'dark',
    label: 'Dark',
    description: 'Always use dark theme',
    icon: 'moon-outline',
  },
];

// ============================================================================
// Component
// ============================================================================

export function ThemeSelector() {
  const { preference, setPreference, colors } = useTheme();
  const [showPicker, setShowPicker] = useState(false);

  // Filter options based on platform
  const visibleOptions = themeOptions.filter(
    (option) =>
      (option.value !== 'ambient' || Platform.OS === 'android') &&
      (option.value !== 'sunrise_sunset' || Platform.OS === 'android')
  );

  const handleThemeChange = async (newPreference: ThemePreference) => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await setPreference(newPreference);
    setShowPicker(false);
  };

  const selectedOption =
    visibleOptions.find((option) => option.value === preference) || visibleOptions[0];
  const styles = createStyles(colors);

  return (
    <View style={styles.container}>
      <SectionLabel>Theme</SectionLabel>
      <Tappable
        style={styles.selectButton}
        onPress={() => setShowPicker(!showPicker)}
        accessibilityLabel="Select theme preference"
        accessibilityRole="button"
        testID="theme-selector-button"
      >
        {selectedOption && (
          <Icon
            name={selectedOption.icon}
            size={pageSpecs.rowIconSize}
            color={colors.textPrimary}
            style={styles.optionIcon}
          />
        )}
        <Text style={styles.selectButtonText} numberOfLines={1}>
          {selectedOption?.label || 'Select Theme'}
        </Text>
        <Icon
          name={showPicker ? 'chevron-up' : 'chevron-down'}
          size={iconSpecs.chevronSize}
          color={colors.textSecondary}
        />
      </Tappable>

      {showPicker && (
        <View style={styles.pickerContainer}>
          {visibleOptions.map((option) => (
            <Tappable
              key={option.value}
              style={[styles.pickerItem, option.value === preference && styles.pickerItemSelected]}
              onPress={() => handleThemeChange(option.value)}
              accessibilityLabel={`${option.label} theme`}
              accessibilityRole="radio"
              accessibilityState={{ checked: option.value === preference }}
              testID={`theme-option-${option.value}`}
            >
              <Icon
                name={option.icon}
                size={pageSpecs.rowIconSize}
                color={option.value === preference ? colors.goldText : colors.textPrimary}
                style={styles.optionIcon}
              />
              <View style={styles.pickerItemContent}>
                <Text
                  style={[
                    styles.pickerItemText,
                    option.value === preference && styles.pickerItemTextSelected,
                  ]}
                >
                  {option.label}
                </Text>
                <Text style={styles.pickerItemDescription}>{option.description}</Text>
              </View>
              {option.value === preference && (
                <Icon name="checkmark" size={iconSizes.control} color={colors.goldText} />
              )}
            </Tappable>
          ))}
        </View>
      )}
    </View>
  );
}

// ============================================================================
// Styles
// ============================================================================

const createStyles = (colors: ReturnType<typeof import('@/theme/tokens').getColors>) =>
  StyleSheet.create({
    container: {
      marginBottom: pageSpecs.sectionGap,
      paddingHorizontal: pageSpecs.sidePadding,
    },
    selectButton: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.lg,
      borderRadius: controlSpecs.radius,
      borderWidth: 1,
      borderColor: colors.borderSecondary,
      height: controlSpecs.height,
      ...fieldSurfaceOf(colors, colors.card),
    },
    // The same icon, size and gap as the other Settings rows (widget, notification, downloads)
    optionIcon: {
      marginRight: spacing.md,
    },
    selectButtonText: {
      flex: 1,
      fontSize: fontSizes.body,
      fontWeight: fontWeights.regular,
      color: colors.textPrimary,
    },
    pickerContainer: {
      marginTop: spacing.sm,
      borderRadius: radii.lg,
      borderWidth: 1,
      borderColor: colors.borderSecondary,
      overflow: 'hidden',
      ...fieldSurfaceOf(colors, colors.card),
    },
    pickerItem: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.lg,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    pickerItemSelected: {
      backgroundColor: colors.control,
    },
    pickerItemContent: {
      flex: 1,
      marginRight: spacing.lg,
    },
    pickerItemText: {
      fontSize: fontSizes.body,
      fontWeight: fontWeights.regular,
      color: colors.textPrimary,
      marginBottom: 2,
    },
    pickerItemTextSelected: {
      fontWeight: fontWeights.regular,
      color: colors.goldText,
    },
    pickerItemDescription: {
      fontSize: fontSizes.bodySmall,
      color: colors.textSecondary,
    },
  });
