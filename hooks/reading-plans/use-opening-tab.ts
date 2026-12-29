import { useIsFocused } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

export type HomeTab = 'my' | 'find' | 'completed';

export function useOpeningTab({
  named,
  answer,
  onLateSwitch,
}: {
  named: HomeTab | null;
  answer: HomeTab | null;
  onLateSwitch: () => void;
}) {
  const [chosen, setChosen] = useState<HomeTab | null>(named);
  const inFront = useIsFocused();
  const waited = useRef(false);
  const tab = chosen ?? answer ?? 'my';

  useEffect(() => {
    if (named) setChosen(named);
  }, [named]);

  useEffect(() => {
    if (!inFront || chosen || named) return;
    if (!answer) {
      waited.current = true;
      return;
    }
    if (waited.current && answer !== 'my') onLateSwitch();
    setChosen(answer);
  }, [inFront, chosen, named, answer, onLateSwitch]);

  const keep = useCallback(() => setChosen((current) => current ?? tab), [tab]);

  return { tab, choose: setChosen, keep };
}
