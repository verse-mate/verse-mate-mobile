import { HttpResponse, http } from 'msw';
import type { GetFeaturesResponse } from '../../../src/api/generated/types.gen';

const URL = 'http://localhost:4000/features';

export const allFeaturesOff: GetFeaturesResponse = { 'reading-plans': false };

export const featuresHandler = (features: GetFeaturesResponse) =>
  http.get(URL, () => HttpResponse.json(features));

export const featuresHandlers = [featuresHandler(allFeaturesOff)];
