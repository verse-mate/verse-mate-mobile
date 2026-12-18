const ROOT = 'unsynced-changes';

export const unsyncedKeys = {
  all: [ROOT] as const,
  summary: (account: string | null) => [ROOT, account] as const,
};
