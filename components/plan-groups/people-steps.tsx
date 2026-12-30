/**
 * What happens to the people of a shared plan, one step after the other: seeing them, removing
 * one, what to do after blocking one, and leaving. A screen holds the step and renders this.
 */

import { useQueryClient } from '@tanstack/react-query';
import type { Dispatch, SetStateAction } from 'react';
import { useTranslation } from 'react-i18next';
import { ConfirmationModal } from '@/components/ui/ConfirmationModal';
import { useToast } from '@/contexts/ToastContext';
import { useLeavePlanGroup, useRemoveMember } from '@/hooks/plan-groups';
import { firstNameOf, type Person } from '@/lib/comments/person';
import { type Member, nextHost, type PlanGroup, youHost } from '@/lib/plan-groups/group';
import { planActionFailureMessage } from '@/lib/reading-plans/errors';
import { planKeys } from '@/lib/reading-plans/query-keys';
import type { Run } from '@/lib/reading-plans/types';
import { CommentsChoiceDialog } from './comments-choice';
import { PeopleSheet } from './people-sheet';

export type PeopleStep =
  | { kind: 'people'; only?: string }
  | { kind: 'remove'; person: Member }
  | { kind: 'blocked'; person: Person }
  | { kind: 'leave' }
  | { kind: 'leaving' };

export function PeopleSteps({
  step,
  onStep,
  group,
  run,
  onLeft,
  onRemoved,
}: {
  step: PeopleStep | null;
  onStep: Dispatch<SetStateAction<PeopleStep | null>>;
  group: PlanGroup;
  run: Pick<Run, 'subscriptionId' | 'status'>;
  onLeft?: () => void;
  onRemoved?: (person: Person) => void;
}) {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const removeMember = useRemoveMember();
  const leaveGroup = useLeavePlanGroup();
  const close = () => onStep(null);

  const remove = (person: Person) => {
    const name = firstNameOf(person, t);
    close();
    removeMember.mutate(
      { groupId: group.id, personId: person.id },
      {
        onSuccess: () => {
          showToast(t('reading_plans.friends.remove.done', { name }), { masked: true });
          onRemoved?.(person);
        },
        onError: (error) =>
          showToast(t(planActionFailureMessage('remove', error), { name }), {
            kind: 'error',
            masked: true,
          }),
      }
    );
  };

  /** Waits for the answer itself: this is gone from the screen as soon as the group is */
  const leave = (deleteComments: boolean) => {
    onStep({ kind: 'leaving' });
    leaveGroup
      .mutateAsync({
        groupId: group.id,
        slug: group.slug,
        subscriptionId: run.subscriptionId,
        deleteComments,
      })
      .then(
        () => {
          showToast(t('reading_plans.friends.leave.done'));
          onLeft?.();
        },
        (error) => showToast(t(planActionFailureMessage('leave', error)), { kind: 'error' })
      )
      .finally(() => onStep((now) => (now?.kind === 'leaving' ? null : now)));
  };

  if (step?.kind === 'people') {
    return (
      <PeopleSheet
        group={group}
        only={step.only}
        onClose={close}
        onBlocked={(person) => {
          void queryClient.invalidateQueries({ queryKey: planKeys.me });
          onStep({ kind: 'blocked', person });
        }}
        onRemove={(person) => onStep({ kind: 'remove', person })}
      />
    );
  }
  if (step?.kind === 'remove') {
    const name = firstNameOf(step.person, t);
    return (
      <ConfirmationModal
        visible
        masked
        icon="person-remove-outline"
        title={t('reading_plans.friends.remove.title', { name })}
        message={t('reading_plans.friends.remove.message', { name })}
        buttons={[
          { text: t('common.cancel'), style: 'cancel', onPress: close, testID: 'remove-cancel' },
          {
            text: t('reading_plans.friends.remove.confirm'),
            label: t('reading_plans.friends.remove.person', { name }),
            style: 'destructive',
            onPress: () => remove(step.person),
            testID: 'remove-confirm',
          },
        ]}
        onClose={close}
      />
    );
  }
  if (step?.kind === 'blocked') {
    const name = firstNameOf(step.person, t);
    const who = youHost(group) ? 'host' : 'member';
    return (
      <ConfirmationModal
        visible
        masked
        icon="checkmark-circle-outline"
        title={t('reading_plans.friends.blocked.title', { name })}
        message={`${t('reading_plans.friends.blocked.message')} ${t(`reading_plans.friends.blocked.${who}`, { name })}`}
        buttons={[
          {
            text: t(`reading_plans.friends.blocked.${who}Stay`, { name }),
            style: 'cancel',
            onPress: close,
            testID: 'blocked-stay',
          },
          {
            text: t(`reading_plans.friends.blocked.${who}End`),
            label: who === 'host' ? t('reading_plans.friends.remove.person', { name }) : undefined,
            style: 'destructive',
            onPress: () => (who === 'host' ? remove(step.person) : onStep({ kind: 'leave' })),
            testID: 'blocked-end',
          },
        ]}
        onClose={close}
      />
    );
  }
  if (step?.kind === 'leave') {
    const heir = nextHost(group);
    const finished = run.status === 'completed';
    return (
      <CommentsChoiceDialog
        icon="log-out-outline"
        words={{
          title: t('reading_plans.friends.leave.title'),
          message: [
            t(`reading_plans.friends.leave.${finished ? 'messageFinished' : 'message'}`),
            ...(heir
              ? [t('reading_plans.friends.leave.newHost', { name: firstNameOf(heir, t) })]
              : []),
          ].join(' '),
          confirm: t('reading_plans.friends.leave.confirm'),
          confirmDeleting: t('reading_plans.friends.leave.confirmDeleting'),
          cancel: t('common.cancel'),
        }}
        onConfirm={leave}
        onClose={close}
      />
    );
  }
  return null;
}
