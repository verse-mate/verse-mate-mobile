import { Slot, useGlobalSearchParams, usePathname } from 'expo-router';
import { useEffect } from 'react';
import { useFragmentRoute } from '../prototype/harness/fragment-route';
import { READY_ATTRIBUTE, setRoute, stateFor } from '../prototype/harness/runtime';
import { StateMarker } from '../prototype/harness/state-marker';
import { productUi } from '../prototype/product-ui';

export default function PrototypeLayout() {
  const path = usePathname();
  const { theme, locale } = useGlobalSearchParams<{ theme?: string; locale?: string }>();
  setRoute(path);
  useFragmentRoute();
  useEffect(() => {
    productUi.applyVariant?.({ theme, locale });
  }, [theme, locale]);
  const state = stateFor(path);
  useEffect(() => {
    productUi.onStateChange?.();
    if (typeof document === 'undefined') return;
    if (state) document.documentElement.setAttribute(READY_ATTRIBUTE, state.id);
    else document.documentElement.removeAttribute(READY_ATTRIBUTE);
  }, [path, state]);
  return (
    <productUi.Providers>
      <Slot />
      {state ? <StateMarker key={`${state.id}?${theme}&${locale}`} id={state.id} /> : null}
    </productUi.Providers>
  );
}
