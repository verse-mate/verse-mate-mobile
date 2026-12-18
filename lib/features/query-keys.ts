export const featureKeys = {
  all: ['features'] as const,
  account: (userId: string | null) => ['features', userId] as const,
};
