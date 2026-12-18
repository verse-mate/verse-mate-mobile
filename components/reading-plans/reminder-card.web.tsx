import { useTranslation } from 'react-i18next';
import { StyleSheet, Text } from 'react-native';
import { Card, text, usePalette } from '@/components/reading-plans/ui';
import { Icon } from '@/components/ui/Icon';
import type { Run } from '@/lib/reading-plans/types';
import { iconSizes, spacing } from '@/theme/tokens';

export function ReminderCard(_props: { run: Run }) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  return (
    <Card style={styles.message}>
      <Icon name="phone-portrait-outline" size={iconSizes.control} color={colors.textSecondary} />
      <Text style={[text.body, styles.flex, { color: colors.textPrimary }]}>
        {t('reading_plans.reminder.appsOnly')}
      </Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  message: { flexDirection: 'row', gap: spacing.md, padding: spacing.lg, alignItems: 'flex-start' },
});
