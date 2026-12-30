import { isNoConnection } from '@/lib/api/no-connection';

export type Refusal =
  | { kind: 'terms'; version: number }
  | { kind: 'refused' | 'help' | 'stopped' | 'tooMany' | 'offline' | 'failed' };

const KINDS: Record<string, Exclude<Refusal['kind'], 'terms'>> = {
  COMMENT_REFUSED: 'refused',
  COMMENT_HELP: 'help',
  COMMENTING_STOPPED: 'stopped',
  TOO_MANY: 'tooMany',
};

type Body = { error?: unknown; details?: { version?: unknown } };

export const isGone = (error: unknown) => (error as Body | null)?.error === 'NOT_FOUND';

/** What the server's answer means for the person who sent something */
export function refusalOf(error: unknown): Refusal {
  if (isNoConnection(error)) return { kind: 'offline' };
  const { error: code, details } = (error ?? {}) as Body;
  if (code === 'TERMS_REQUIRED') return { kind: 'terms', version: Number(details?.version) };
  return { kind: (typeof code === 'string' && KINDS[code]) || 'failed' };
}
