/** Tells a person that the team hid their name and picture from the others, and where to write */

import { useTranslation } from 'react-i18next';
import { StyleSheet, Text } from 'react-native';
import { text, usePalette } from '@/components/reading-plans/ui';
import { Private } from '@/components/ui/Private';
import { CONTACT } from '@/lib/comments/rules';
import { spacing } from '@/theme/tokens';
import { openLink } from '@/utils/open-link';
import { TextLink } from './ui';

export function HiddenNameNote() {
  const { t } = useTranslation();
  const { colors } = usePalette();
  return (
    <Private style={styles.note} testID="hidden-name-note">
      <Text style={[text.label, { color: colors.textPrimary }]}>
        {t('comments.hiddenNote', { name: t('comments.hiddenName') })}
      </Text>
      <TextLink
        title={CONTACT}
        onPress={() => void openLink(`mailto:${CONTACT}`)}
        testID="hidden-name-contact"
      />
    </Private>
  );
}

const styles = StyleSheet.create({ note: { gap: spacing.sm } });
