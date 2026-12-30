/** The way to the people this account blocked. It is there only when there is at least one */

import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { Icon } from '@/components/ui/Icon';
import { SectionLabel } from '@/components/ui/SectionLabel';
import { Tappable } from '@/components/ui/Tappable';
import { useTheme } from '@/contexts/ThemeContext';
import { useBlockedPeople } from '@/hooks/comments';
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

export function BlockedPeopleRow() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = createStyles(colors);
  const { people } = useBlockedPeople();
  if (!people?.length) return null;

  const title = t('comments.blocked.title');
  const count = t('comments.blocked.count', { count: people.length });
  return (
    <View style={styles.section}>
      <SectionLabel>{t('comments.blocked.section')}</SectionLabel>
      <Tappable
        style={styles.row}
        onPress={() => router.push('/blocked-people')}
        accessibilityRole="button"
        accessibilityLabel={`${title}. ${count}`}
        testID="settings-blocked-people"
      >
        <Icon
          name="ban-outline"
          size={pageSpecs.rowIconSize}
          color={colors.textPrimary}
          style={styles.icon}
        />
        <View style={styles.words}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.count}>{count}</Text>
        </View>
        <Icon name="chevron-forward" size={iconSpecs.chevronSize} color={colors.textSecondary} />
      </Tappable>
    </View>
  );
}

const createStyles = (colors: ReturnType<typeof getColors>) =>
  StyleSheet.create({
    section: { marginBottom: pageSpecs.sectionGap, paddingHorizontal: pageSpecs.sidePadding },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: pageSpecs.boxPadding,
      paddingHorizontal: spacing.lg,
      borderWidth: 1,
      borderRadius: controlSpecs.radius,
      ...fieldSurfaceOf(colors, colors.card),
      backgroundColor: colors.card,
      borderColor: colors.borderSecondary,
    },
    icon: { marginRight: spacing.md },
    words: { flex: 1 },
    title: {
      fontSize: fontSizes.body,
      fontWeight: fontWeights.regular,
      color: colors.textPrimary,
    },
    count: { fontSize: fontSizes.bodySmall, marginTop: 2, color: colors.textSecondary },
  });
