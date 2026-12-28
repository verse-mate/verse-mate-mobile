export const NAVIGATED = 'prototype:navigated';

const underBase = (pathname: string, base: string) =>
  pathname === base || pathname.startsWith(`${base}/`);

const routeIn = (pathname: string, base: string) =>
  pathname.slice(base.length).replace(/\/$/, '') || '/';

export const routeInHash = (hash: string) =>
  hash.startsWith('#/') ? hash.slice(1).split(/[?#]/)[0].replace(/\/$/, '') || '/' : undefined;

const routePart = (hash: string) =>
  hash.startsWith('#/') ? hash.slice(1).split('#')[0] : undefined;

export const reconcileTarget = (hash: string, shown: string) => {
  const route = routePart(hash);
  if (!route) return undefined;
  return (route.split('?')[0].replace(/\/$/, '') || '/') === shown ? undefined : route;
};

export const paramsNow = () => {
  const params = new URLSearchParams(location.search);
  const query = routePart(location.hash)?.split('?')[1];
  if (query) for (const [key, value] of new URLSearchParams(query)) params.set(key, value);
  return params;
};

export const asFragment = (url: string | URL, base: string): string | URL => {
  const target = new URL(String(url), location.href);
  const own = `${location.pathname}${location.search}`;
  if (target.origin !== new URL(location.href).origin || !underBase(target.pathname, base))
    return url;
  if (`${target.pathname}${target.search}` === own) {
    const route = routePart(location.hash);
    return route && target.hash !== '' && !target.hash.startsWith('#/')
      ? `${own}#${route}${target.hash}`
      : url;
  }
  const anchor = target.hash.startsWith('#/') ? '' : target.hash;
  return `${own}#${routeIn(target.pathname, base)}${target.search}${anchor}`;
};

let installed = false;

export const moveByFragment = (base: string) => {
  if (installed) return;
  installed = true;
  for (const method of ['pushState', 'replaceState'] as const) {
    const original = history[method].bind(history);
    history[method] = (data: unknown, unused: string, url?: string | URL | null) => {
      original(data, unused, url == null ? url : asFragment(url, base));
      dispatchEvent(new Event(NAVIGATED));
    };
  }
};

export const onNavigate = (notify: () => void) => {
  addEventListener('popstate', notify);
  addEventListener(NAVIGATED, notify);
  return () => {
    removeEventListener('popstate', notify);
    removeEventListener(NAVIGATED, notify);
  };
};
