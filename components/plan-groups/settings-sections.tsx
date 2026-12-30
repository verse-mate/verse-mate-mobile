/** What a shared plan adds to the plan's settings: its people, and the invitation for the host */

import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { HostInstance } from 'react-native';
import { MessageCard } from '@/components/comments/ui';
import { ActionRow } from '@/components/reading-plans/rows';
import { Card, Section } from '@/components/reading-plans/ui';
import { ConfirmationModal } from '@/components/ui/ConfirmationModal';
import { Private } from '@/components/ui/Private';
import { useToast } from '@/contexts/ToastContext';
import { useReplaceInvitation } from '@/hooks/plan-groups';
import type { PlanGroup } from '@/lib/plan-groups/group';
import { PEOPLE_LIMIT } from '@/lib/plan-groups/invitation';
import { planActionFailureMessage } from '@/lib/reading-plans/errors';
import { takeFocus } from '@/utils/take-focus';
import { PersonRow } from './people';

export function PeopleSection({
  group,
  focused,
  onOpen,
}: {
  group: PlanGroup;
  /** Whose row takes the focus, after the one it was on is gone */
  focused: { id: string } | undefined;
  onOpen: (personId: string) => void;
}) {
  const { t } = useTranslation();
  const row = useRef<HostInstance>(null);
  useEffect(() => {
    if (focused) takeFocus(row.current);
  }, [focused]);
  return (
    <Section title={t('reading_plans.friends.together')}>
      <Private>
        <Card>
          {group.people.map((person, i) => (
            <PersonRow
              key={person.id}
              inCard
              last={i === group.people.length - 1}
              person={person}
              ref={person.id === focused?.id ? row : undefined}
              onPress={() => onOpen(person.id)}
            />
          ))}
        </Card>
      </Private>
    </Section>
  );
}

/** Only the host has it, and only until the plan's last date */
export function InvitationSection({
  group,
  onInvite,
  onCopy,
}: {
  group: PlanGroup;
  onInvite?: () => void;
  onCopy: () => void;
}) {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const replaceInvitation = useReplaceInvitation();
  const [replacing, setReplacing] = useState(false);
  const room = PEOPLE_LIMIT - group.people.length;
  const close = () => setReplacing(false);

  const replace = () => {
    close();
    replaceInvitation.mutate(group.id, {
      onSuccess: () => showToast(t('reading_plans.friends.newLink.done')),
      onError: (error) =>
        showToast(t(planActionFailureMessage('newLink', error)), { kind: 'error' }),
    });
  };

  if (room > 0 && !onInvite) return null;
  return (
    <Section title={t('reading_plans.friends.invitation')}>
      {onInvite ? (
        <Card>
          <ActionRow
            inCard
            icon="person-add-outline"
            title={t('reading_plans.friends.invite')}
            hint={t('reading_plans.friends.room', { count: room })}
            onPress={onInvite}
            testID="invitation-send"
          />
          <ActionRow
            inCard
            icon="copy-outline"
            title={t('reading_plans.friends.copyInvitation')}
            onPress={onCopy}
            testID="invitation-copy"
          />
          <ActionRow
            inCard
            last
            icon="link-outline"
            title={t('reading_plans.friends.newLink.row')}
            hint={t('reading_plans.friends.newLink.hint')}
            onPress={() => setReplacing(true)}
            testID="invitation-replace"
          />
        </Card>
      ) : (
        <MessageCard
          icon="person-outline"
          title={t('reading_plans.friends.full')}
          body={t('reading_plans.friends.fullHint')}
          testID="invitation-full"
        />
      )}
      <ConfirmationModal
        visible={replacing}
        icon="link-outline"
        title={t('reading_plans.friends.newLink.title')}
        message={t('reading_plans.friends.newLink.message')}
        buttons={[
          { text: t('common.cancel'), style: 'cancel', onPress: close },
          {
            text: t('reading_plans.friends.newLink.confirm'),
            style: 'default',
            onPress: replace,
            testID: 'invitation-replace-confirm',
          },
        ]}
        onClose={close}
      />
    </Section>
  );
}
