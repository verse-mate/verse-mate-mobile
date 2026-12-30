/**
 * Whether a request failed because it never got an answer from the server. Browsers raise a
 * TypeError for that; on phones Expo's own fetch raises a plain Error that says "fetch failed".
 */
export function isNoConnection(error: unknown): boolean {
  const { name, message } = (error ?? {}) as { name?: unknown; message?: unknown };
  return name === 'TypeError' || (typeof message === 'string' && message.startsWith('fetch failed'));
}
