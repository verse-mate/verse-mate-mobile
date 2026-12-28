import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { type Href, router, useLocalSearchParams } from 'expo-router';
import { type ReactNode, useEffect, useLayoutEffect, useState } from 'react';
import { Platform } from 'react-native';
import { changeLanguage } from '@/lib/i18n';

export const TODAY = '2026-12-28';

const DRAWN_RUNS: Record<string, string> = {
  'run-gospels-in-30-days': 'day/today',
  'run-gospels-behind': 'day/behind',
};

type Move = typeof router.push;
const themeShown = () => {
  if (Platform.OS !== 'web') return '';
  const { hash, search } = window.location;
  const theme = new URLSearchParams(hash.split('?')[1] ?? search).get('theme');
  return theme ? `?theme=${theme}` : '';
};
const addressOf = (state: string) => `/noticket-100-design/${state}${themeShown()}` as Href;
export const go = (state: string) => router.push(addressOf(state));

const drawn = (href: Href): string | null => {
  const path = typeof href === 'string' ? href : href.pathname;
  const params = (typeof href === 'string' ? {} : (href.params ?? {})) as Record<string, string>;
  if (path === '/plans') return 'my-plans/several';
  if (path === '/plans/[slug]') return params.slug === 'hope' ? 'plan/page' : null;
  const run = path?.match(/^\/plans\/run\/([^/]+)$/)?.[1];
  return run
    ? (DRAWN_RUNS[run === '[subscriptionId]' ? params.subscriptionId : run] ?? null)
    : null;
};

const toDrawn =
  (move: Move): Move =>
  (href, options) => {
    const path = typeof href === 'string' ? href : href.pathname;
    if (path?.startsWith('/noticket-100-design/')) return move(href, options);
    const state = drawn(href);
    if (state) move(addressOf(state), options);
  };

for (const name of ['push', 'replace'] as const) {
  let move = toDrawn(router[name]);
  Object.defineProperty(router, name, {
    configurable: true,
    enumerable: true,
    get: () => move,
    set: (given: Move) => {
      move = toDrawn(given);
    },
  });
}

export function Fresh({ children }: { children: ReactNode }) {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } })
  );
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

export const appScreen = (Screen: () => ReactNode, params: Record<string, string>) =>
  function AppScreen() {
    const given = useLocalSearchParams<Record<string, string>>();
    const ready = Object.entries(params).every(([key, value]) => given[key] === value);
    useEffect(() => {
      if (ready) return;
      const mounted = setTimeout(() => router.setParams(params), 0);
      return () => clearTimeout(mounted);
    }, [params, ready]);
    return ready ? (
      <Fresh>
        <Screen />
      </Fresh>
    ) : null;
  };

export function InSpanish() {
  useEffect(() => {
    void changeLanguage('es');
    return () => {
      void changeLanguage('en');
    };
  }, []);
  return null;
}

const LARGE = 2;
const LARGE_IN_BARS = 1.3;
const LARGE_IN_TIGHT_TABS = 1.2;
const HEADER_BOTTOM = 60;

export function LargeText() {
  useLayoutEffect(() => {
    if (Platform.OS !== 'web') return;
    const grown = new WeakSet<Element>();
    const grow = () => {
      for (const element of document.querySelectorAll<HTMLElement>('#root [dir="auto"], input')) {
        if (grown.has(element)) continue;
        grown.add(element);
        const inHeader = element.getBoundingClientRect().bottom < HEADER_BOTTOM;
        const inTabs = element.closest('[role="tablist"]');
        const inBars = inTabs && window.innerWidth < 340 ? LARGE_IN_TIGHT_TABS : LARGE_IN_BARS;
        const scale = inHeader || inTabs ? inBars : LARGE;
        const { fontSize, lineHeight } = getComputedStyle(element);
        element.style.fontSize = `${Number.parseFloat(fontSize) * scale}px`;
        if (lineHeight !== 'normal')
          element.style.lineHeight = `${Number.parseFloat(lineHeight) * scale}px`;
      }
    };
    grow();
    const observer = new MutationObserver(grow);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);
  return null;
}
