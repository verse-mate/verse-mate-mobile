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
import { trackPlanInvitationSent } from '@/lib/analytics/plan-group-events';
import { invitationMessage } from '@/lib/plan-groups/invitation';

type Invited = { slug: string; title: string; durationDays: number; startDate: string };

const closedByReader = (error: unknown) => (error as Error | null)?.name === 'AbortError';

type Outcome = 'sent' | 'closed' | 'no-sheet';

async function openShareSheet(message: string): Promise<Outcome> {
  if (Platform.OS !== 'web') {
    const { action } = await Share.share({ message });
    return action === Share.dismissedAction ? 'closed' : 'sent';
  }
  if (!navigator.share) return 'no-sheet';
  return navigator.share({ text: message }).then(
    () => 'sent',
    (error) => (closedByReader(error) ? 'closed' : 'no-sheet')
  );
}

export function useSendInvitation() {
  const { t, i18n } = useTranslation();
  const { showToast } = useToast();
  const { date } = usePlanReader();

  const copyMessage = useCallback(
    async ({ slug }: Invited, message: string, copied: string) => {
      const done = await Clipboard.setStringAsync(message).catch(() => false);
      if (!done) {
        showToast(t('reading_plans.friends.copyFailed'), { kind: 'error' });
        return;
      }
      trackPlanInvitationSent({ slug, how: 'copied' });
      showToast(copied);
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
      const outcome = await openShareSheet(message).catch((): Outcome => 'no-sheet');
      if (outcome === 'sent') trackPlanInvitationSent({ slug: plan.slug, how: 'share_sheet' });
      if (outcome === 'no-sheet') {
        await copyMessage(plan, message, t('reading_plans.friends.copiedToPaste'));
      }
    },
    [messageFor, copyMessage, t]
  );

  const copy = useCallback(
    (plan: Invited, code: string) =>
      copyMessage(plan, messageFor(plan, code), t('reading_plans.friends.copied')),
    [messageFor, copyMessage, t]
  );

  return { send, copy };
}
