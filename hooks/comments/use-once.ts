/**
 * Runs one thing at a time under each name. A second tap while the first one is still under way
 * does nothing, even when it lands before the screen was drawn again.
 */

import { useCallback, useRef, useState } from 'react';

export function useOnce() {
  const running = useRef(new Set<string>());
  const [underWay, setUnderWay] = useState<readonly string[]>([]);

  const once = useCallback(async (name: string, work: () => Promise<void>) => {
    if (running.current.has(name)) return;
    running.current.add(name);
    setUnderWay([...running.current]);
    try {
      await work();
    } finally {
      running.current.delete(name);
      setUnderWay([...running.current]);
    }
  }, []);

  return { once, underWay };
}
