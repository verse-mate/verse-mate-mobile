/** Being told what friends do in the plans shared with them: the switch, and the one offer of it */

import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking } from 'react-native';
import { NotificationsOff } from '@/components/reading-plans/notifications-off';
import { SwitchRow } from '@/components/reading-plans/rows';
import { Card, Section } from '@/components/reading-plans/ui';
import { ConfirmationModal } from '@/components/ui/ConfirmationModal';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { useOnceAllowed } from '@/hooks/use-once-allowed';
import { isHidden } from '@/lib/comments/person';
import {
  type FriendsActivity,
  loadFriendsActivity,
  meetFriendsActivity,
  phoneMayAllow,
  turnFriendsActivityOff,
  turnFriendsActivityOn,
} from '@/lib/notifications/friends-activity';
import type { PlanGroup } from '@/lib/plan-groups/group';

/** The page is seen first, and whatever was open before has gone */
const OFFER_AFTER_MS = 600;

export function FriendsActivitySection() {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const account = useAuth().user?.id;
  const [{ on, notAllowed }, setActivity] = useState<FriendsActivity>({
    on: false,
    notAllowed: false,
  });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    if (account) void loadFriendsActivity(account).then((stored) => live && setActivity(stored));
    return () => {
      live = false;
    };
  }, [account]);

  const change = async (wanted: boolean, justAllowed = false) => {
    if (busy || !account) return;
    setBusy(true);
    const result = wanted
      ? await turnFriendsActivityOn(account, { justAllowed })
      : await turnFriendsActivityOff(account);
    setBusy(false);
    if (result === 'failed') {
      showToast(t(`reading_plans.friends.activity.${wanted ? 'onFailed' : 'offFailed'}`), {
        kind: 'error',
      });
      return;
    }
    setActivity({ on: result === 'on', notAllowed: result === 'not-allowed' });
  };

  useOnceAllowed(notAllowed, () => void change(true, true));

  return (
    <Section title={t('reading_plans.friends.activity.section')}>
      <Card>
        <SwitchRow
          title={t('reading_plans.friends.activity.title')}
          hint={t('reading_plans.friends.activity.hint')}
          on={on}
          busy={busy}
          onPress={() => void change(!on)}
          testID="friends-activity"
        />
      </Card>
      {notAllowed ? (
        <NotificationsOff
          message={t('reading_plans.friends.activity.notAllowed')}
          testID="friends-activity-open-settings"
        />
      ) : null}
    </Section>
  );
}

type Step = 'offer' | 'not-allowed' | 'phone-settings' | null;

/** Shown over the plan's day while nothing else is open there */
export function FriendsActivityOffer({ group, plan }: { group: PlanGroup; plan: string }) {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const account = useAuth().user?.id;
  const [step, setStep] = useState<Step>(null);
  const withOthers = group.people.length > 1;
  const newest = group.people[group.people.length - 1];

  useFocusEffect(
    useCallback(() => {
      if (!account) return;
      const timer = setTimeout(async () => {
        if ((await meetFriendsActivity(account, { withOthers })) === 'offer') setStep('offer');
      }, OFFER_AFTER_MS);
      return () => clearTimeout(timer);
    }, [account, withOthers])
  );

  const close = () => setStep(null);
  const turnOn = async (justAllowed = false) => {
    if (!account) return;
    close();
    if ((await turnFriendsActivityOn(account, { justAllowed })) === 'failed')
      showToast(t('reading_plans.friends.activity.offerFailed'), { kind: 'error' });
  };
  const accept = async () => {
    if (await phoneMayAllow()) await turnOn();
    else setStep('not-allowed');
  };
  useOnceAllowed(step === 'phone-settings', () => void turnOn(true));

  const offTheScreen = step === null || step === 'phone-settings';
  const offering = step !== 'not-allowed';
  const joined = newest.you
    ? t('reading_plans.friends.activity.together', { plan })
    : t('reading_plans.friends.activity.joined', {
        name: (isHidden(newest) ? null : newest.firstName) ?? t('reading_plans.friends.someReader'),
      });

  return (
    <ConfirmationModal
      masked
      visible={!offTheScreen}
      icon={offering ? 'notifications-outline' : 'notifications-off-outline'}
      title={offering ? joined : t('reading_plans.friends.activity.notAllowedTitle')}
      message={t(`reading_plans.friends.activity.${offering ? 'offer' : 'allowThem'}`)}
      buttons={[
        {
          text: t('reading_plans.friends.activity.notNow'),
          style: 'cancel',
          onPress: close,
          testID: 'friends-activity-not-now',
        },
        offering
          ? {
              text: t('reading_plans.friends.activity.turnOn'),
              style: 'default',
              onPress: () => void accept(),
              testID: 'friends-activity-turn-on',
            }
          : {
              text: t('reading_plans.reminder.openSettings'),
              style: 'default',
              onPress: () => {
                setStep('phone-settings');
                void Linking.openSettings();
              },
              testID: 'friends-activity-open-settings',
            },
      ]}
      onClose={close}
    />
  );
}
