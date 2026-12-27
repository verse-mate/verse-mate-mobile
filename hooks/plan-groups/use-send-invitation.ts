/**
 * Hands the invitation to the phone's share sheet. A browser without one gets it copied, and says
 * so. Closing the share sheet is not a failure: the plan stays shared, to invite again.
 */

import * as Clipboard from 'expo-clipboard';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Share } from 'react-native';
import { useToast } from '@/contexts/ToastContext';
import { usePlanReader } from '@/hooks/reading-plans/use-plan-progress';
import { invitationMessage } from '@/lib/plan-groups/invitation';

type Invited = { title: string; durationDays: number; startDate: string };

const closedByReader = (error: unknown) => (error as Error | null)?.name === 'AbortError';

/** Answers whether there was a share sheet to open */
async function openShareSheet(message: string): Promise<boolean> {
  if (Platform.OS !== 'web') {
    await Share.share({ message });
    return true;
  }
  if (!navigator.share) return false;
  return navigator.share({ text: message }).then(() => true, closedByReader);
}

export function useSendInvitation() {
  const { t, i18n } = useTranslation();
  const { showToast } = useToast();
  const { date } = usePlanReader();

  const copyMessage = useCallback(
    async (message: string, copied: string) => {
      const done = await Clipboard.setStringAsync(message).catch(() => false);
      if (done) showToast(copied);
      else showToast(t('reading_plans.friends.copyFailed'), { kind: 'error' });
    },
    [showToast, t]
  );

  const messageFor = useCallback(
    (plan: Invited, code: string) => invitationMessage({ ...plan, code }, date, i18n.language, t),
    [date, i18n.language, t]
  );

  const send = useCallback(
    async (plan: Invited, code: string) => {
      const message = messageFor(plan, code);
      const opened = await openShareSheet(message).catch(() => false);
      if (!opened) await copyMessage(message, t('reading_plans.friends.copiedToPaste'));
    },
    [messageFor, copyMessage, t]
  );

  const copy = useCallback(
    (plan: Invited, code: string) =>
      copyMessage(messageFor(plan, code), t('reading_plans.friends.copied')),
    [messageFor, copyMessage, t]
  );

  return { send, copy };
}
