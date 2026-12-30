/**
 * The message for someone who may be in danger: a few caring words, who to call or text where
 * they are, and what to do in an emergency. It closes only when the person closes it.
 */

import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  PrimaryButton,
  SecondaryButton,
  Sheet,
  text,
  usePalette,
} from '@/components/reading-plans/ui';
import { helpHere } from '@/lib/comments/help-lines';
import { fontWeights, spacing } from '@/theme/tokens';
import { openLink } from '@/utils/open-link';
import { SaidFailure } from './ui';

type Way = { title: string; url: string; number?: string; testID: string };

const DIRECTORY = 'https://findahelpline.com';

/** The ways to get help where the person is, the first one being the one to try first */
export function useWaysToGetHelp() {
  const { t } = useTranslation();
  const [unreached, setUnreached] = useState<string | null>(null);
  const { line } = helpHere();
  const call = (number: string): Way => ({
    title: t('comments.help.call', { number }),
    url: `tel:${number}`,
    number,
    testID: 'comment-help-call',
  });
  const ways: Record<typeof line, Way[]> = {
    us: [
      call('988'),
      {
        title: t('comments.help.text', { number: '988' }),
        url: 'sms:988',
        number: '988',
        testID: 'comment-help-text',
      },
    ],
    br: [call('188')],
    elsewhere: [{ title: t('comments.help.find'), url: DIRECTORY, testID: 'comment-help-find' }],
  };
  const open = async ({ url, number }: Pick<Way, 'url' | 'number'>) => {
    setUnreached(null);
    if (!(await openLink(url)) && number) setUnreached(number);
  };
  const failure = unreached && t('comments.help.cannotOpen', { number: unreached });
  return { ways: ways[line], about: t(`comments.help.about_${line}`), open, failure };
}

export function HelpDetails() {
  const { colors } = usePalette();
  const { ways, about, open, failure } = useWaysToGetHelp();
  return (
    <View style={styles.details}>
      {ways.map((way, index) => {
        const WayButton = index === 0 ? PrimaryButton : SecondaryButton;
        return (
          <WayButton
            key={way.url}
            title={way.title}
            onPress={() => void open(way)}
            testID={way.testID}
          />
        );
      })}
      {failure ? <SaidFailure message={failure} /> : null}
      <Text style={[text.label, styles.about, { color: colors.textSecondary }]}>{about}</Text>
    </View>
  );
}

function EmergencyNumber({
  number,
  onCall,
  children,
}: {
  number: string;
  onCall: (way: Pick<Way, 'url' | 'number'>) => void;
  children?: string;
}) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const url = `tel:${number}`;
  const linkOrPress =
    Platform.OS === 'web' ? { href: url } : { onPress: () => onCall({ url, number }) };
  return (
    <Text
      accessibilityRole="link"
      accessibilityLabel={t('comments.help.call', { number })}
      {...linkOrPress}
      style={[styles.number, { color: colors.goldText }]}
      testID="comment-help-emergency"
    >
      {children}
    </Text>
  );
}

/**
 * What to do in an emergency, with the number to call when we know it for this country. Speaks
 * to the person in danger, or about them when it is given a name.
 */
export function EmergencyLine({ about }: { about?: string }) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const { emergency, region } = helpHere();
  const { open, failure } = useWaysToGetHelp();
  const words = about ? 'comments.worried' : 'comments.help';
  return (
    <View style={styles.emergency}>
      <Text style={[text.body, styles.emergencyWords, { color: colors.textPrimary }]}>
        {emergency ? (
          <Trans
            i18nKey={`${words}.danger`}
            context={region ?? undefined}
            values={{ number: emergency, name: about }}
            components={{
              number: <EmergencyNumber number={emergency} onCall={(way) => void open(way)} />,
            }}
          />
        ) : (
          t(`${words}.dangerAnywhere`, { name: about })
        )}
      </Text>
      {failure ? <SaidFailure message={failure} /> : null}
    </View>
  );
}

export function HelpSheet({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  return (
    <Sheet title={t('comments.help.title')} onClose={onClose} masked overOthers>
      <ScrollView style={styles.scrolls} testID="comment-help">
        <Text style={[text.body, { color: colors.textPrimary }]}>{t('comments.help.lead')}</Text>
        <HelpDetails />
        <EmergencyLine />
        <Text style={[text.label, styles.limits, { color: colors.textSecondary }]}>
          {t('comments.help.limits')}
        </Text>
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  scrolls: { flexShrink: 1 },
  details: { gap: spacing.sm, paddingTop: spacing.xl },
  about: { textAlign: 'center' },
  emergency: { paddingTop: spacing.xl, gap: spacing.sm },
  emergencyWords: { fontWeight: fontWeights.semibold },
  number: { textDecorationLine: 'underline' },
  limits: { paddingTop: spacing.md },
});
