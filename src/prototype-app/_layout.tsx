import { Slot, useGlobalSearchParams, usePathname } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';
import { READY_ATTRIBUTE, setRoute, stateFor } from '../prototype/harness/runtime';
import { productUi } from '../prototype/product-ui';

export default function PrototypeLayout() {
  const path = usePathname();
  const { theme, locale } = useGlobalSearchParams<{ theme?: string; locale?: string }>();
  setRoute(path);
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
      {state ? (
        <View
          testID={`prototype-state:${state.id}`}
          accessible
          accessibilityLabel={`prototype-state:${state.id}`}
          pointerEvents="none"
          style={{ position: 'absolute', left: 0, top: '50%', width: 1, height: 1 }}
        />
      ) : null}
    </productUi.Providers>
  );
}
