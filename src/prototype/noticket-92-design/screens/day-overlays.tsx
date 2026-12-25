import { MenuSheet, MissedSheet } from '@/app/plans/run/[subscriptionId]';
import { usePlanRun } from '@/hooks/reading-plans/use-plan-progress';
import { opens, RUN_ID } from '../api';

export const PlanMenu = ({ closeTo, shared }: { closeTo: string; shared?: boolean }) => (
  <MenuSheet
    behind={false}
    onInvite={opens(shared ? 'day/invitation-copied' : 'day/nobody-joined')}
    onClose={opens(closeTo)}
    onSettings={opens('settings/host')}
    onCatchUp={opens(closeTo)}
    onStop={opens('settings/stop-shared')}
  />
);

export function MissedDays() {
  const run = usePlanRun(RUN_ID).data;
  if (!run) return null;
  return (
    <MissedSheet
      run={run}
      note="Your friends read on the same dates, so a shared plan’s days don’t move."
      onClose={opens('day/with-friends')}
      onSelect={opens('day/with-friends')}
    />
  );
}
