/**
 * Says once that the host took the reader out of a shared plan: the plan goes on, and their
 * comments stay unless they say otherwise. Closed without an answer, it asks again next time. It
 * waits for anything else that is open on the screen.
 */

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useToast } from '@/contexts/ToastContext';
import { useCloseRemoval } from '@/hooks/plan-groups';
import { planActionFailureMessage } from '@/lib/reading-plans/errors';
import type { Run } from '@/lib/reading-plans/types';
import { CommentsChoiceDialog } from './comments-choice';

export function RemovedDialog({ run, waits }: { run: Run; waits: boolean }) {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const closeRemoval = useCloseRemoval();
  const [closed, setClosed] = useState(false);
  const groupId = run.removedFrom;
  if (!groupId || closed || waits) return null;

  const answer = (deleteComments: boolean) => {
    setClosed(true);
    closeRemoval.mutate(
      { groupId, subscriptionId: run.subscriptionId, deleteComments },
      {
        onError: (error) => {
          setClosed(false);
          showToast(t(planActionFailureMessage('closeRemoval', error)), { kind: 'error' });
        },
      }
    );
  };

  return (
    <CommentsChoiceDialog
      gentle
      icon="book-outline"
      words={{
        title: t('reading_plans.friends.removed.title', { plan: run.title }),
        message: t('reading_plans.friends.removed.message'),
        confirm: t('reading_plans.friends.removed.confirm'),
        confirmDeleting: t('reading_plans.friends.removed.confirmDeleting'),
      }}
      onConfirm={answer}
      onClose={() => setClosed(true)}
    />
  );
}
