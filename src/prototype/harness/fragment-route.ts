import { usePathname, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import { reconcileTarget } from './fragment';

const POP_WINDOW_MS = 300;

export const useFragmentRoute = () => {
  const path = usePathname();
  const router = useRouter();
  const shown = useRef(path);
  const popping = useRef(false);
  shown.current = path;
  const check = useCallback(() => {
    if (typeof document === 'undefined') return;
    const target = reconcileTarget(location.hash, shown.current);
    if (target) router.replace(target as never);
  }, [router]);
  useEffect(check, [check]);
  useEffect(() => {
    if (popping.current) check();
  }, [path, check]);
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onPop = () => {
      popping.current = true;
      setTimeout(check, 0);
      setTimeout(() => {
        popping.current = false;
      }, POP_WINDOW_MS);
    };
    addEventListener('popstate', onPop);
    return () => removeEventListener('popstate', onPop);
  }, [check]);
};
