/**
 * Shows the message for someone who may be in danger, over whatever is on screen.
 *
 * It opens when a comment comes back with an offer of help, and also when that answer arrived
 * late: the app asks for late answers when it opens, when it returns to the front, and every
 * minute while a comment of this account waits to be checked, for a little over a day. A late
 * answer counts as shown only once the person closes the message.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery } from '@tanstack/react-query';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import { HelpSheet } from '@/components/comments/help-sheet';
import { useAuth } from '@/contexts/AuthContext';
import { getCommentsLateHelp, postCommentsLateHelpByCommentIdShown } from '@/src/api/generated/sdk.gen';

const ASK_EVERY_MS = 60_000;
const WAITS_AT_MOST_MS = 25 * 60 * 60 * 1000;
const WAITING_SINCE = '@versemate:comment_waiting_since';

type HelpOffer = {
  offerHelp: () => void;
  /** Says whether a comment of this account waits to be checked, so a late offer of help is asked for */
  setWaiting: (waiting: boolean) => void;
  timesClosed: number;
};

const HelpOfferContext = createContext<HelpOffer | null>(null);

const lateHelpKey = (account: string | undefined) => ['comments', 'late-help', account] as const;

function useWaiting(account: string | undefined) {
  const key = `${WAITING_SINCE}:${account}`;
  const [since, setSince] = useState<number | null>(null);

  useEffect(() => {
    let current = true;
    setSince(null);
    if (!account) return;
    AsyncStorage.getItem(key)
      .then((saved) => {
        if (current && saved) setSince(Number(saved));
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [account, key]);

  const setWaiting = useCallback(
    (waiting: boolean) => {
      const now = Date.now();
      setSince(waiting ? now : null);
      const saved = waiting ? AsyncStorage.setItem(key, String(now)) : AsyncStorage.removeItem(key);
      saved.catch(() => {});
    },
    [key]
  );

  return [since, setWaiting] as const;
}

export function HelpOfferProvider({ children }: { children: ReactNode }) {
  const account = useAuth().user?.id;
  const [waitingSince, setWaiting] = useWaiting(account);
  const [offered, setOffered] = useState(false);
  const [timesClosed, setTimesClosed] = useState(0);
  const [seen, setSeen] = useState<string[]>([]);

  const late = useQuery({
    queryKey: lateHelpKey(account),
    queryFn: async () => (await getCommentsLateHelp({ throwOnError: true })).data.comments,
    enabled: !!account,
    staleTime: 0,
    refetchInterval: () =>
      waitingSince !== null && Date.now() - waitingSince < WAITS_AT_MOST_MS ? ASK_EVERY_MS : false,
  });
  const { refetch } = late;
  const unseen = account ? (late.data ?? []).filter((id) => !seen.includes(id)) : [];

  useEffect(() => {
    if (!account) return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refetch();
    });
    return () => subscription.remove();
  }, [account, refetch]);

  const close = () => {
    setOffered(false);
    setTimesClosed((times) => times + 1);
    setSeen((ids) => [...ids, ...unseen]);
    for (const commentId of unseen) {
      void postCommentsLateHelpByCommentIdShown({ path: { commentId } }).catch(() => {});
    }
  };

  const offerHelp = useCallback(() => setOffered(true), []);
  const value = useMemo(
    () => ({ offerHelp, setWaiting, timesClosed }),
    [offerHelp, setWaiting, timesClosed]
  );

  return (
    <HelpOfferContext.Provider value={value}>
      {children}
      {offered || unseen.length > 0 ? <HelpSheet onClose={close} /> : null}
    </HelpOfferContext.Provider>
  );
}

export function useHelpOffer(): HelpOffer {
  const offer = useContext(HelpOfferContext);
  if (!offer) throw new Error('useHelpOffer must be used within a HelpOfferProvider');
  return offer;
}
