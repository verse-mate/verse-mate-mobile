/**
 * What a reader can do about a comment or a person: report, block, and delete a comment of their
 * own. One sheet stays open from the options through the report to the thanks.
 */

import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text } from 'react-native';
import { ActionRow } from '@/components/reading-plans/rows';
import { Sheet, text, usePalette } from '@/components/reading-plans/ui';
import { ConfirmationModal } from '@/components/ui/ConfirmationModal';
import { DrawerWideButton } from '@/components/ui/DrawerWideButton';
import { useToast } from '@/contexts/ToastContext';
import { type Reported, useReport } from '@/hooks/comments';
import type { Comment } from '@/lib/comments/comment';
import { firstNameOf, type Person } from '@/lib/comments/person';
import { isGone } from '@/lib/comments/refusals';
import { deleteCommentsByCommentId } from '@/src/api/generated/sdk.gen';
import { drawerSpecs } from '@/theme/tokens';
import { BlockDialog } from './block-dialog';
import { ReportForm, ReportThanks, WorriedHelp } from './report';

type Step = 'options' | 'report' | 'thanks' | 'worried' | 'block';

export function OptionsSheet({
  about,
  title,
  onClose,
  onChanged,
  onBlocked,
  children,
}: {
  about: Reported;
  title: string;
  onClose: () => void;
  /** The conversation is worth reading again: a comment left it */
  onChanged?: () => void;
  onBlocked: (person: Person) => void;
  /** The options themselves */
  children: (go: { report: () => void; block: () => void }) => ReactNode;
}) {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const [step, setStep] = useState<Step>('options');
  const person = about.kind === 'comment' ? about.comment.person : about.person;
  const name = firstNameOf(person, t);
  const report = useReport({
    about,
    onSent: (reason) => {
      const worried = reason === 'worried';
      setStep(worried ? 'worried' : 'thanks');
      if (!worried) onChanged?.();
    },
    onGone: () => {
      onClose();
      showToast(t('comments.gone'), { kind: 'info' });
      onChanged?.();
    },
  });
  const block = () => setStep('block');

  if (step === 'block') {
    return <BlockDialog person={person} onClose={onClose} onBlocked={onBlocked} />;
  }
  const steps: Record<typeof step, { title: string; content: ReactNode }> = {
    options: { title, content: children({ report: () => setStep('report'), block }) },
    report: {
      title: t(`comments.report.${about.kind}Title`, { name }),
      content: <ReportForm about={about.kind} name={name} report={report} />,
    },
    thanks: {
      title: t('comments.thanks.title'),
      content: <ReportThanks about={about.kind} name={name} onBlock={block} onDone={onClose} />,
    },
    worried: { title: t('comments.worried.title'), content: <WorriedHelp name={name} /> },
  };
  return (
    <Sheet
      masked
      title={steps[step].title}
      onBack={step === 'report' ? () => setStep('options') : undefined}
      onClose={onClose}
    >
      {steps[step].content}
    </Sheet>
  );
}

/** The options of a comment in a conversation: someone else's, or the reader's own */
export function CommentOptions({
  comment,
  onClose,
  onChanged,
  onBlocked,
}: {
  comment: Comment;
  onClose: () => void;
  onChanged: () => void;
  onBlocked: (person: Person) => void;
}) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  if (comment.person.you) {
    return <OwnCommentOptions comment={comment} onClose={onClose} onChanged={onChanged} />;
  }
  const name = firstNameOf(comment.person, t);
  return (
    <OptionsSheet
      about={{ kind: 'comment', comment }}
      title={t('comments.menu.title', { name })}
      onClose={onClose}
      onChanged={onChanged}
      onBlocked={onBlocked}
    >
      {({ report, block }) => (
        <>
          <Text
            numberOfLines={3}
            style={[text.label, styles.comment, { color: colors.textSecondary }]}
          >
            {comment.text}
          </Text>
          <ActionRow
            icon="flag-outline"
            title={t('comments.menu.report')}
            hint={t('comments.menu.reportHint')}
            onPress={report}
            testID="comment-options-report"
          />
          <ActionRow
            icon="ban-outline"
            title={t('comments.menu.block', { name })}
            hint={t('comments.menu.blockHint')}
            onPress={block}
            testID="comment-options-block"
          />
        </>
      )}
    </OptionsSheet>
  );
}

function OwnCommentOptions({
  comment,
  onClose,
  onChanged,
}: {
  comment: Comment;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const [asking, setAsking] = useState(false);
  const erase = async () => {
    onClose();
    try {
      await deleteCommentsByCommentId({ path: { commentId: comment.id }, throwOnError: true });
    } catch (error) {
      if (!isGone(error)) {
        showToast(t('comments.delete.failed'), { kind: 'error' });
        return;
      }
    }
    onChanged();
  };
  if (!asking) {
    return (
      <Sheet title={t('comments.menu.ownTitle')} onClose={onClose}>
        <DrawerWideButton
          destructive
          icon="trash-outline"
          label={t('comments.delete.confirm')}
          onPress={() => setAsking(true)}
          testID="comment-options-delete"
        />
      </Sheet>
    );
  }
  return (
    <ConfirmationModal
      visible
      icon="trash-outline"
      title={t('comments.delete.title')}
      message={t('comments.delete.message')}
      buttons={[
        {
          text: t('common.cancel'),
          style: 'cancel',
          onPress: onClose,
          testID: 'comment-delete-cancel',
        },
        {
          text: t('comments.delete.confirm'),
          style: 'destructive',
          onPress: () => void erase(),
          testID: 'comment-delete-confirm',
        },
      ]}
      onClose={onClose}
    />
  );
}

const styles = StyleSheet.create({
  comment: { paddingBottom: drawerSpecs.labelToContent },
});
