import { HttpResponse, http } from 'msw';
import type { GetFeaturesResponse } from '../../../src/api/generated/types.gen';

const URL = 'http://localhost:4000/features';
const PUBLIC_URL = 'http://localhost:4000/features/public';

export const allFeaturesOff: GetFeaturesResponse = { 'reading-plans': false, memorize: false };

export const featuresHandler = (features: GetFeaturesResponse) =>
  http.get(URL, () => HttpResponse.json(features));

/** GET /features/public: what a signed-out reader is told. */
export const publicFeaturesHandler = (features: GetFeaturesResponse) =>
  http.get(PUBLIC_URL, () => HttpResponse.json(features));

export const featuresHandlers = [
  featuresHandler(allFeaturesOff),
  publicFeaturesHandler(allFeaturesOff),
];
