/** The comments on a day of a shared plan, and sending one */

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useIsFocused } from 'expo-router';
import { useSendComment } from '@/hooks/comments';
import { PLAN_NETWORK, usePlanReader } from '@/hooks/reading-plans/use-plan-progress';
import { useComingBack } from '@/hooks/use-coming-back';
import type { Comment } from '@/lib/comments/comment';
import { fetchDayTalk, sendToDayTalk } from '@/lib/plan-groups/talk';
import type { PlanStoreError } from '@/lib/reading-plans/errors';
import { planKeys } from '@/lib/reading-plans/query-keys';

const ASK_EVERY_MS = 30_000;

/** `live` is for an open conversation: what the others write appears on its own */
export function useDayTalk(groupId: string | null, day: number, { live }: { live: boolean }) {
  const { account } = usePlanReader();
  const here = useIsFocused();
  const query = useQuery<Comment[], PlanStoreError>({
    ...PLAN_NETWORK,
    queryKey: planKeys.talk(account, groupId ?? '', day),
    queryFn: () => fetchDayTalk(groupId ?? '', day),
    enabled: groupId !== null,
    staleTime: 0,
    refetchInterval: live && here && ASK_EVERY_MS,
  });
  const { refetch } = query;
  useComingBack(() => {
    if (groupId) void refetch({ cancelRefetch: false });
  });
  return query;
}

export function useSendToDayTalk(groupId: string, day: number, onSent: () => void) {
  const { account, date } = usePlanReader();
  const queryClient = useQueryClient();
  const talk = planKeys.talk(account, groupId, day);
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: talk }),
      queryClient.invalidateQueries({ queryKey: planKeys.group(account, groupId, date) }),
    ]);
  const sending = useSendComment({
    send: async (text) => {
      const comment = await sendToDayTalk(groupId, day, text);
      onSent();
      queryClient.setQueryData<Comment[]>(
        talk,
        (known) => known && [...known.filter(({ id }) => id !== comment.id), comment]
      );
      return { waiting: comment.status === 'waiting' };
    },
    onChanged: refresh,
  });
  return { ...sending, refresh };
}
