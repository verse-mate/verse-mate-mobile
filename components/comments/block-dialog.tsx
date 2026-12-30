/**
 * Asks before blocking a person, and blocks them. A failure is said in a toast, once the dialog
 * is out of its way.
 */

import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ConfirmationModal } from '@/components/ui/ConfirmationModal';
import { useToast } from '@/contexts/ToastContext';
import { BLOCKED_PEOPLE } from '@/hooks/comments';
import { firstNameOf, type Person } from '@/lib/comments/person';
import { putPeopleByPersonIdBlock } from '@/src/api/generated/sdk.gen';

export function BlockDialog({
  person,
  onClose,
  onBlocked,
}: {
  person: Person;
  onClose: () => void;
  onBlocked: (person: Person) => void;
}) {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const name = firstNameOf(person, t);
  const block = async () => {
    onClose();
    try {
      await putPeopleByPersonIdBlock({ path: { personId: person.id }, throwOnError: true });
    } catch {
      showToast(t('comments.block.failed', { name }), { kind: 'error', masked: true });
      return;
    }
    void queryClient.invalidateQueries({ queryKey: BLOCKED_PEOPLE });
    onBlocked(person);
  };
  return (
    <ConfirmationModal
      visible
      masked
      icon="ban-outline"
      title={t('comments.block.title', { name })}
      message={t('comments.block.message', { name })}
      buttons={[
        { text: t('common.cancel'), style: 'cancel', onPress: onClose, testID: 'block-cancel' },
        {
          text: t('comments.block.confirm'),
          style: 'destructive',
          onPress: () => void block(),
          testID: 'block-confirm',
        },
      ]}
      onClose={onClose}
    />
  );
}
