/**
 * What a person agrees to before their first comment, and again when the terms change: the
 * community rules in short, who reads a comment, the terms and the privacy policy, and their age.
 */

import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/Button';
import { FailureLine, Sheet, text, usePalette } from '@/components/reading-plans/ui';
import { Icon, type IconName } from '@/components/ui/Icon';
import { PRIVACY_URL, TERMS_URL } from '@/lib/comments/rules';
import { drawerSpecs, pageSpecs, spacing } from '@/theme/tokens';
import { LinkRow, PageLink } from './ui';

const RULES: { icon: IconName; rule: string }[] = [
  { icon: 'heart-outline', rule: 'comments.agreement.kind' },
  { icon: 'close', rule: 'comments.agreement.clean' },
  { icon: 'warning-outline', rule: 'comments.agreement.safe' },
  { icon: 'lock-closed-outline', rule: 'comments.agreement.private' },
  { icon: 'book-outline', rule: 'comments.agreement.scripture' },
];

const FIRST_VERSION = 1;

export function AgreementSheet({
  version,
  busy,
  failed,
  onAgree,
  onClose,
  onClosing,
}: {
  version: number;
  busy: boolean;
  failed: boolean;
  onAgree: () => void;
  onClose: () => void;
  onClosing: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  return (
    <Sheet
      title={t(
        version > FIRST_VERSION ? 'comments.agreement.titleAgain' : 'comments.agreement.title'
      )}
      onClose={onClose}
      onClosing={onClosing}
    >
      <ScrollView style={styles.scrolls} testID="comment-agreement">
        <View role="list" style={styles.rules}>
          {RULES.map(({ icon, rule }) => (
            <View key={rule} role="listitem" style={styles.rule}>
              <Icon name={icon} size={pageSpecs.rowIconSize} color={colors.textSecondary} />
              <Text style={[text.body, styles.words, { color: colors.textPrimary }]}>
                {t(rule)}
              </Text>
            </View>
          ))}
        </View>
        <Text style={[text.label, styles.check, { color: colors.textSecondary }]}>
          {t('comments.agreement.check')}
        </Text>
        <View style={styles.links}>
          <LinkRow>
            <PageLink
              title={t('comments.agreement.terms')}
              url={TERMS_URL}
              testID="comment-agreement-terms"
            />
            <PageLink
              title={t('comments.agreement.privacy')}
              url={PRIVACY_URL}
              testID="comment-agreement-privacy"
            />
          </LinkRow>
        </View>
      </ScrollView>
      <View style={styles.actions}>
        {failed ? <FailureLine message={t('comments.agreement.failed')} /> : null}
        <Button
          title={t('comments.agreement.agree')}
          fullWidth
          loading={busy}
          onPress={onAgree}
          testID="comment-agreement-agree"
        />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  scrolls: { flexShrink: 1 },
  rules: { gap: spacing.md },
  rule: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' },
  words: { flex: 1 },
  check: { paddingTop: spacing.md },
  links: { paddingTop: spacing.md },
  actions: { paddingTop: drawerSpecs.contentToActions, gap: spacing.md },
});
