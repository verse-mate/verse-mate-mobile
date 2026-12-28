import '@expo/metro-runtime';
import './src/prototype/product-setup';
import { ExpoRoot } from 'expo-router';
import { renderRootComponent } from 'expo-router/build/renderRootComponent';
import Head from 'expo-router/head';
import { createElement } from 'react';
import { startPrototype } from './src/prototype/harness/bootstrap';
import { moveByFragment } from './src/prototype/harness/fragment';
import { BASE } from './src/prototype/harness/runtime';

const context = require.context(
  './src/prototype-app',
  true,
  /^(?:\.\/)(?!(?:(?:(?:.*\+api)|(?:\+middleware)|(?:\+(html|native-intent))))\.[tj]sx?$).*(?:\.android|\.ios|\.native)?\.[tj]sx?$/
);

export function PrototypeApp() {
  return createElement(Head.Provider, null, createElement(ExpoRoot, { context }));
}

if (typeof document !== 'undefined') moveByFragment(BASE);
(globalThis as { __EXPO_ROUTER_HYDRATE__?: boolean }).__EXPO_ROUTER_HYDRATE__ = false;
startPrototype().then(() => renderRootComponent(PrototypeApp));
