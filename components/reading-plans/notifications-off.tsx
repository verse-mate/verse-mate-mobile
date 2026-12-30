/** Says that the phone does not let VerseMate send notifications, with the way to allow them */

import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { Icon } from '@/components/ui/Icon';
import { pageSpecs, spacing } from '@/theme/tokens';
import { announce } from '@/utils/announce';
import { Card, SecondaryButton, text, usePalette } from './ui';

export function NotificationsOff({ message, testID }: { message: string; testID: string }) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  useEffect(() => announce(message), [message]);
  return (
    <Card style={styles.card}>
      <View style={styles.message}>
        <Icon
          name="notifications-off-outline"
          size={pageSpecs.rowIconSize}
          color={colors.textSecondary}
        />
        <Text style={[text.body, styles.words, { color: colors.textPrimary }]}>{message}</Text>
      </View>
      <SecondaryButton
        title={t('reading_plans.reminder.openSettings')}
        onPress={() => void Linking.openSettings()}
        testID={testID}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { padding: pageSpecs.boxPadding, gap: pageSpecs.boxPadding },
  message: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  words: { flex: 1 },
});
