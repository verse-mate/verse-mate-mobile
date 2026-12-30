import { FEATURES, useFeature } from '@/hooks/features/use-feature';

/** Whether this account may open a plan to friends. Those already shared do not ask */
export function useCanShare(): boolean {
  const plans = useFeature(FEATURES.readingPlans);
  const groups = useFeature(FEATURES.planGroups);
  return plans && groups;
}
