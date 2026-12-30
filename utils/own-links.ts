/**
 * Links this app owns: the web app's (EXPO_PUBLIC_WEB_URL, the one associated domain, whose paths
 * are the same as ours) and the custom scheme, which Expo writes with an empty authority
 * (`versemate:///jesus`) and people write with two slashes (`versemate://jesus`).
 */

const SCHEME = 'versemate://';

export function webOrigin(): string | null {
  const raw = process.env.EXPO_PUBLIC_WEB_URL?.trim() || 'https://app.versemate.org';
  try {
    return new URL(raw).origin;
  } catch {
    return null;
  }
}

/** The path of a link this app owns, or null for anyone else's link. */
export function ownPath(url: string): string | null {
  if (url.startsWith(SCHEME)) {
    const rest = url.slice(SCHEME.length);
    return rest.startsWith('/') ? rest : `/${rest}`;
  }
  if (!/^https?:\/\//.test(url)) return null;
  try {
    const parsed = new URL(url);
    if (parsed.origin !== webOrigin()) return null;
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return null;
  }
}
