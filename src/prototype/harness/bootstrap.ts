import { requireNativeModule } from 'expo-modules-core';
import { LogBox, NativeModules } from 'react-native';
import { product } from '../product';
import { track } from './quiet';
import { answer, FIXTURE_LATENCY_MS, log, MEDIA, UNANSWERED_HEADER } from './runtime';

const DEV_SERVER_HOSTS = new Set(['localhost', '127.0.0.1', '10.0.2.2']);

const devServer = () => new URL(NativeModules.SourceCode.getConstants().scriptURL).origin;

declare const __METRO_GLOBAL_PREFIX__: string | undefined;

const trackBundles = () => {
  const name = `${typeof __METRO_GLOBAL_PREFIX__ === 'undefined' ? '' : __METRO_GLOBAL_PREFIX__}__loadBundleAsync`;
  const loaders = globalThis as unknown as Record<
    string,
    ((path: unknown) => Promise<void>) | undefined
  >;
  const load = loaders[name];
  if (load) loaders[name] = (path) => track(load(path));
};

const sessionInMemory = () => {
  const memory = new Map<string, string>();
  const store = requireNativeModule('ExpoSecureStore');
  const getSync = store.getValueWithKeySync.bind(store);
  const getAsync = store.getValueWithKeyAsync.bind(store);
  store.getValueWithKeySync = (key: string, options: object) =>
    memory.has(key) ? memory.get(key) : getSync(key, options);
  store.getValueWithKeyAsync = async (key: string, options: object) =>
    memory.has(key) ? memory.get(key) : getAsync(key, options);
  store.setValueWithKeySync = (value: string, key: string) => memory.set(key, value) && true;
  store.setValueWithKeyAsync = async (value: string, key: string) => {
    memory.set(key, value);
  };
  store.deleteValueWithKeyAsync = async (key: string) => {
    memory.delete(key);
  };
  return (key: string, value: string) => {
    memory.set(key, value);
  };
};

export const startPrototype = async () => {
  LogBox.ignoreAllLogs();
  product.writeSession(sessionInMemory());
  Object.assign(globalThis, { __prototype: log });
  trackBundles();
  const apiBase = product.apiBase('');
  const realFetch = globalThis.fetch;
  const answerFetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    if (DEV_SERVER_HOSTS.has(url.hostname)) return realFetch(input, init);
    const result = answer(request.method, url, apiBase);
    if (result.kind === 'blocked') return new Response(null, { status: 204 });
    await new Promise((resolve) => setTimeout(resolve, FIXTURE_LATENCY_MS));
    if (result.kind === 'unanswered') {
      const line = `${request.method} ${url.pathname}`;
      console.warn(`[prototype] no fixture: ${line}`);
      return new Response(JSON.stringify({ prototype: 'no fixture for this request' }), {
        status: 501,
        headers: { [UNANSWERED_HEADER]: line },
      });
    }
    return new Response(
      JSON.stringify(result.body).replaceAll(`"${MEDIA}`, `"${devServer()}${MEDIA}`),
      { status: result.status, headers: { 'Content-Type': 'application/json' } }
    );
  };
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) =>
    track(answerFetch(input, init))) as typeof fetch;
};
