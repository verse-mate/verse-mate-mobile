import { HttpResponse, http } from 'msw';
import { setPostHogInstance, setupClientInterceptors } from '@/lib/api/client-interceptors';
import {
  getReadingPlansPlansBySlug,
  postCommentsTerms,
  postPeopleByPersonIdReports,
} from '@/src/api/generated/sdk.gen';
import { mockTooMany } from '../../mocks/handlers/comments.handlers';
import { mockPostHog } from '../../mocks/posthog-mock';
import { server } from '../../mocks/server';

const API = 'http://localhost:4000';

describe('refusals about a person and the error reports', () => {
  beforeAll(() => setupClientInterceptors());
  beforeEach(() => {
    mockPostHog.captureException.mockClear();
    setPostHogInstance(mockPostHog);
  });
  afterEach(() => setPostHogInstance(null));

  it('says nothing about a refused comment or report', async () => {
    server.use(http.post(`${API}/people/:personId/reports`, mockTooMany));

    const terms = await postCommentsTerms({ body: { version: 9 } });
    const report = await postPeopleByPersonIdReports({
      path: { personId: 'bruno' },
      body: { reason: 'name' },
    });

    expect(terms.response?.status).toBe(403);
    expect(report.response?.status).toBe(429);
    expect(mockPostHog.captureException).not.toHaveBeenCalled();
  });

  it('still reports a comment route that breaks, and refusals elsewhere', async () => {
    server.use(http.post(`${API}/comments/terms`, () => HttpResponse.json({}, { status: 500 })));

    await postCommentsTerms({ body: { version: 1 } });
    await getReadingPlansPlansBySlug({ path: { slug: 'no-such-plan' } });

    expect(
      mockPostHog.captureException.mock.calls.map(([, context]) => context.statusCode)
    ).toEqual([500, 404]);
  });
});
