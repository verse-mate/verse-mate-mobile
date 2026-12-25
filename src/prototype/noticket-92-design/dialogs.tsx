import { useState } from 'react';
import { ConfirmationModal } from '@/components/ui/ConfirmationModal';
import { go, opens, useGroup } from './api';
import { firstName } from './copy';
import { DeleteCommentsRow } from './parts';

const useNameOf = (id: string) => {
  const person = useGroup().data?.people.find((p) => p.id === id);
  return person ? firstName(person) : null;
};

export function BlockDialog({ personId, backTo }: { personId: string; backTo: string }) {
  const group = useGroup().data;
  const name = useNameOf(personId);
  const host = group?.people.some((p) => p.you && p.host);
  if (!name) return null;
  return (
    <ConfirmationModal
      visible
      icon="ban-outline"
      title={`Block ${name}?`}
      message={`You won’t see each other’s comments any more, in any plan. ${name} won’t be told.`}
      buttons={[
        { text: 'Cancel', style: 'cancel', onPress: opens(backTo) },
        {
          text: 'Block',
          style: 'destructive',
          onPress: () => go(host ? 'people/after-block-host' : 'people/after-block-member'),
        },
      ]}
      onClose={opens(backTo)}
    />
  );
}

export function AfterBlockDialog({ personId, host }: { personId: string; host?: boolean }) {
  const name = useNameOf(personId);
  if (!name) return null;
  const both = `You’re both still in this shared plan, and see each other’s name and finished days.`;
  return host ? (
    <ConfirmationModal
      visible
      icon="checkmark-circle-outline"
      title={`${name} is blocked`}
      message={`${both} If you remove ${name}, they keep the plan, read it alone, and can’t join this one again.`}
      buttons={[
        { text: `Keep ${name}`, style: 'cancel', onPress: opens('talk/comments') },
        { text: 'Remove', style: 'destructive', onPress: opens('settings/removed') },
      ]}
      onClose={opens('talk/comments')}
    />
  ) : (
    <ConfirmationModal
      visible
      icon="checkmark-circle-outline"
      title={`${name} is blocked`}
      message={`${both} You can leave it and keep reading on your own.`}
      buttons={[
        { text: 'Stay', style: 'cancel', onPress: opens('day/with-friends') },
        { text: 'Leave', style: 'destructive', onPress: opens('settings/leave') },
      ]}
      onClose={opens('day/with-friends')}
    />
  );
}

export const DeleteCommentDialog = () => (
  <ConfirmationModal
    visible
    icon="trash-outline"
    title="Delete this comment?"
    message="It disappears for everyone, and can’t be brought back."
    buttons={[
      { text: 'Cancel', style: 'cancel', onPress: opens('talk/comments') },
      { text: 'Delete', style: 'destructive', onPress: opens('talk/comments') },
    ]}
    onClose={opens('talk/comments')}
  />
);

export const NoticesOfferDialog = () => (
  <ConfirmationModal
    visible
    icon="notifications-outline"
    title="Bruno joined you"
    message="Want to know when friends join, read or write in the plans you share? At most one notification a day."
    buttons={[
      { text: 'Not Now', style: 'cancel', onPress: opens('day/with-friends') },
      { text: 'Turn On', style: 'default', onPress: opens('day/with-friends') },
    ]}
    onClose={opens('day/with-friends')}
  />
);

export function RemovedDialog() {
  const [open, setOpen] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const close = () => setOpen(false);
  return (
    <ConfirmationModal
      visible={open}
      icon="book-outline"
      title="Reading Hope on your own"
      message="You’re no longer in the shared plan. Your days and everything you’ve read stay with you."
      buttons={[
        deleting
          ? { text: 'Delete and Continue', style: 'destructive', onPress: close }
          : { text: 'Continue', style: 'default', onPress: close },
      ]}
      onClose={close}
    >
      <DeleteCommentsRow chosen={deleting} onChange={setDeleting} />
    </ConfirmationModal>
  );
}

export function LeaveDialog({ alsoDelete = false }: { alsoDelete?: boolean }) {
  const [deleting, setDeleting] = useState(alsoDelete);
  return (
    <ConfirmationModal
      visible
      stacked
      icon="log-out-outline"
      title="Leave this shared plan?"
      message="You keep the plan and everything you’ve read, and go on alone. Bruno becomes the host."
      buttons={[
        {
          text: deleting ? 'Delete and Leave' : 'Leave',
          style: 'destructive',
          onPress: opens('day/left'),
        },
        { text: 'Cancel', style: 'cancel', onPress: opens('settings/host') },
      ]}
      onClose={opens('settings/host')}
    >
      <DeleteCommentsRow chosen={deleting} onChange={setDeleting} />
    </ConfirmationModal>
  );
}

export function StopDialog() {
  const [deleting, setDeleting] = useState(false);
  return (
    <ConfirmationModal
      visible
      stacked
      icon="alert-circle-outline"
      title="Stop this plan?"
      message="Your progress in Hope will be lost, its reminder turned off, and you leave the shared plan. Your badges and streak stay."
      buttons={[
        {
          text: deleting ? 'Delete and stop plan' : 'Stop plan',
          style: 'destructive',
          onPress: opens('plans/starts-later'),
        },
        { text: 'Keep reading', style: 'cancel', onPress: opens('settings/host') },
      ]}
      onClose={opens('settings/host')}
    >
      <DeleteCommentsRow chosen={deleting} onChange={setDeleting} />
    </ConfirmationModal>
  );
}

export function RemoveDialog({ personId }: { personId: string }) {
  const name = useNameOf(personId);
  if (!name) return null;
  return (
    <ConfirmationModal
      visible
      icon="person-remove-outline"
      title={`Remove ${name}?`}
      message={`${name} keeps the plan and reads it alone, and can’t join this shared plan again. Their comments stay.`}
      buttons={[
        { text: 'Cancel', style: 'cancel', onPress: opens('settings/host') },
        { text: 'Remove', style: 'destructive', onPress: opens('settings/removed') },
      ]}
      onClose={opens('settings/host')}
    />
  );
}

export const ReplaceLinkDialog = () => (
  <ConfirmationModal
    visible
    icon="link-outline"
    title="Replace the link?"
    message="The link you sent before stops working. People already in the plan stay in it."
    buttons={[
      { text: 'Cancel', style: 'cancel', onPress: opens('settings/host') },
      { text: 'Replace', style: 'default', onPress: opens('settings/host') },
    ]}
    onClose={opens('settings/host')}
  />
);
