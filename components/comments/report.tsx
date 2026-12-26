/**
 * The steps of a report, inside the sheet it was opened from: the reasons with a note, the thanks
 * with the offer to block, and, for a report made out of worry, where to find help.
 */

import { useCallback, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Keyboard,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Button } from '@/components/Button';
import { PickRow } from '@/components/reading-plans/rows';
import { SecondaryButton, text, usePalette } from '@/components/reading-plans/ui';
import { DrawerWideButton } from '@/components/ui/DrawerWideButton';
import type { Report, Reported } from '@/hooks/comments';
import { helpHere } from '@/lib/comments/help-lines';
import { NOTE_LIMIT } from '@/lib/comments/rules';
import { drawerSpecs, spacing } from '@/theme/tokens';
import { announce } from '@/utils/announce';
import { EmergencyLine, HelpDetails } from './help-sheet';
import { GrowingField, SaidFailure } from './ui';

const TYPING_PAUSE_MS = 1000;

function NoteCount({ written, tooLong }: { written: number; tooLong: boolean }) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const words = t('comments.report.count', { written, limit: NOTE_LIMIT });
  useEffect(() => {
    const pause = setTimeout(() => announce(words), TYPING_PAUSE_MS);
    return () => clearTimeout(pause);
  }, [words]);
  return (
    <Text style={[text.caption, { color: tooLong ? colors.error : colors.textSecondary }]}>
      {words}
    </Text>
  );
}

export function ReportForm({
  about,
  name,
  report,
}: {
  about: Reported['kind'];
  name: string;
  report: Report;
}) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const scroller = useRef<ScrollViewInstance>(null);
  const writing = useRef(false);
  const keepNoteInSight = useCallback(() => {
    if (writing.current) scroller.current?.scrollToEnd({ animated: false });
  }, []);
  useEffect(() => {
    const up = Keyboard.addListener('keyboardDidShow', keepNoteInSight);
    return () => up.remove();
  }, [keepNoteInSight]);
  return (
    <>
      <ScrollView
        ref={scroller}
        onLayout={keepNoteInSight}
        onContentSizeChange={keepNoteInSight}
        style={styles.scrolls}
        keyboardShouldPersistTaps="handled"
        testID="report-reasons"
      >
        <Text style={[text.label, styles.intro, { color: colors.textSecondary }]}>
          {t(`comments.report.${about}Intro`, { name })}
        </Text>
        <View accessibilityRole="radiogroup">
          {report.reasons.map((reason) => (
            <PickRow
              key={reason}
              title={t(`comments.report.reasons.${reason}`)}
              picked={reason === report.reason}
              onPress={() => report.setReason(reason)}
              testID={`report-reason-${reason}`}
            />
          ))}
        </View>
        <View style={styles.note}>
          <GrowingField
            value={report.note}
            onChangeText={report.setNote}
            onFocus={() => {
              writing.current = true;
            }}
            onBlur={() => {
              writing.current = false;
            }}
            editable={!report.sending}
            invalid={report.tooLong}
            accessibilityLabel={t('comments.report.note')}
            placeholder={t('comments.report.notePlaceholder')}
            testID="report-note"
          />
          {report.note.length > 0 ? (
            <NoteCount written={report.written} tooLong={report.tooLong} />
          ) : null}
        </View>
      </ScrollView>
      <View style={styles.actions}>
        {report.failure ? <SaidFailure message={t(`comments.answer.${report.failure}`)} /> : null}
        <Button
          title={t('comments.report.send')}
          fullWidth
          disabled={!report.canSend}
          loading={report.sending}
          onPress={() => void report.send()}
          testID="report-send"
        />
      </View>
    </>
  );
}

export function ReportThanks({
  about,
  name,
  onBlock,
  onDone,
}: {
  about: Reported['kind'];
  name: string;
  onBlock: () => void;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const next = t(
    about === 'comment' ? 'comments.thanks.commentGone' : 'comments.thanks.personStays'
  );
  return (
    <>
      <ScrollView style={styles.scrolls}>
        <Text style={[text.body, { color: colors.textPrimary }]}>
          {`${t('comments.thanks.time')} ${next}`}
        </Text>
        <Text style={[text.body, styles.paragraph, { color: colors.textSecondary }]}>
          {t('comments.thanks.offer', { name })}
        </Text>
      </ScrollView>
      <View style={styles.actions}>
        <DrawerWideButton
          destructive
          icon="ban-outline"
          label={t('comments.menu.block', { name })}
          onPress={onBlock}
          testID="report-block"
        />
        <SecondaryButton title={t('comments.thanks.done')} onPress={onDone} testID="report-done" />
      </View>
    </>
  );
}

export function WorriedHelp({ name }: { name: string }) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  return (
    <ScrollView style={styles.scrolls}>
      <Text style={[text.body, { color: colors.textPrimary }]}>
        {`${t('comments.thanks.time')} ${t('comments.worried.lead', { name })}`}
      </Text>
      <HelpDetails />
      <EmergencyLine about={name} />
      <Text style={[text.label, styles.paragraph, { color: colors.textSecondary }]}>
        {t('comments.worried.limits', { context: helpHere().line })}
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scrolls: { flexShrink: 1 },
  intro: { paddingBottom: drawerSpecs.labelToContent },
  note: { gap: spacing.xs, paddingTop: spacing.md },
  paragraph: { paddingTop: spacing.md },
  actions: { paddingTop: drawerSpecs.contentToActions, gap: spacing.md },
});
