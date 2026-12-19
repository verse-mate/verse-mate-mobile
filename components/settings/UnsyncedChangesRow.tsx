import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { type StyleProp, StyleSheet, Text, type ViewStyle } from 'react-native';
import { Icon } from '@/components/ui/Icon';
import { Tappable } from '@/components/ui/Tappable';
import { useTheme } from '@/contexts/ThemeContext';
import { useUnsyncedSummary } from '@/hooks/offline';
import {
  controlSpecs,
  fieldSurfaceOf,
  fontSizes,
  fontWeights,
  type getColors,
  iconSpecs,
  pageSpecs,
  spacing,
} from '@/theme/tokens';

export function UnsyncedChangesRow({ style }: { style?: StyleProp<ViewStyle> }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = createStyles(colors);
  const { summary } = useUnsyncedSummary();
  const count = summary.entries.length;
  if (count === 0) return null;

  return (
    <Tappable
      style={[styles.row, style]}
      onPress={() => router.push('/unsynced-changes')}
      accessibilityRole="button"
      accessibilityLabel={t('settings.unsynced.row', { count })}
      accessibilityHint={t('settings.unsynced.row_a11y')}
      testID="unsynced-changes-row"
    >
      <Icon
        name="alert-circle-outline"
        size={pageSpecs.rowIconSize}
        color={colors.warning}
        style={styles.icon}
      />
      <Text style={styles.label}>{t('settings.unsynced.row', { count })}</Text>
      <Icon name="chevron-forward" size={iconSpecs.chevronSize} color={colors.textSecondary} />
    </Tappable>
  );
}

const createStyles = (colors: ReturnType<typeof getColors>) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: pageSpecs.boxPadding,
      paddingHorizontal: spacing.lg,
      borderWidth: 1,
      borderColor: colors.borderSecondary,
      borderRadius: controlSpecs.radius,
      ...fieldSurfaceOf(colors, colors.card),
    },
    icon: {
      marginRight: spacing.md,
    },
    label: {
      flex: 1,
      fontSize: fontSizes.body,
      fontWeight: fontWeights.regular,
      color: colors.textPrimary,
    },
  });
