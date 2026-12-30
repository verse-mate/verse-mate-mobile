import type { TFunction } from 'i18next';
import type { PlanSegment } from './types';

export const segmentLabel = (t: TFunction, segment: PlanSegment): string =>
  segment.kind === 'devotional' ? t('reading_plans.devotional.title') : segment.label;
