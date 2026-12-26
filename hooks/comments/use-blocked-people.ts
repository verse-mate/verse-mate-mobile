/** The people this account blocked, the most recent first, and the way to unblock one */

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { type Person, toPerson } from '@/lib/comments/person';
import { deletePeopleByPersonIdBlock, getPeopleBlocked } from '@/src/api/generated/sdk.gen';

export const BLOCKED_PEOPLE = ['comments', 'blocked'] as const;

export function useBlockedPeople() {
  const account = useAuth().user?.id;
  const queryClient = useQueryClient();
  const queryKey = [...BLOCKED_PEOPLE, account];
  const { data, isError, refetch } = useQuery({
    queryKey,
    queryFn: async () => (await getPeopleBlocked({ throwOnError: true })).data.people.map(toPerson),
    enabled: !!account,
  });
  const unblock = async ({ id }: Person) => {
    await deletePeopleByPersonIdBlock({ path: { personId: id }, throwOnError: true });
    await queryClient.cancelQueries({ queryKey });
    queryClient.setQueryData<Person[]>(queryKey, (people) => people?.filter((p) => p.id !== id));
  };
  return { people: data, isError, refetch, unblock };
}
