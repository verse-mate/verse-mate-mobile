import { HttpResponse, http } from 'msw';
import { setPostHogInstance, setupClientInterceptors } from '@/lib/api/client-interceptors';
import {
  deleteCommentsByCommentId,
  getPlanGroupsInvitationsByCode,
  getReadingPlansPlansBySlug,
  postCommentsTerms,
  postPeopleByPersonIdReports,
  postPlanGroupsInvitationsByCodeJoin,
  putPeopleByPersonIdBlock,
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

  it('says nothing about an answer the shared plans give in normal use, only about one that breaks', async () => {
    const invitation = `${API}/plan-groups/invitations/:code`;
    server.use(
      http.get(invitation, () => HttpResponse.json({}, { status: 404 })),
      http.post(`${invitation}/join`, () => HttpResponse.json({}, { status: 409 }))
    );
    const path = { code: 'k7m2q9x4w8n3p5r6' };

    await getPlanGroupsInvitationsByCode({ path });
    await postPlanGroupsInvitationsByCodeJoin({ path, body: { today: '2027-01-08' } });
    expect(mockPostHog.captureException).not.toHaveBeenCalled();

    server.use(http.get(invitation, () => HttpResponse.json({}, { status: 500 })));
    await getPlanGroupsInvitationsByCode({ path });
    expect(mockPostHog.captureException).toHaveBeenCalledTimes(1);
  });

  it('still reports a comment route that breaks, and refusals elsewhere', async () => {
    server.use(http.post(`${API}/comments/terms`, () => HttpResponse.json({}, { status: 500 })));

    await postCommentsTerms({ body: { version: 1 } });
    await getReadingPlansPlansBySlug({ path: { slug: 'no-such-plan' } });

    expect(
      mockPostHog.captureException.mock.calls.map(([, context]) => context.statusCode)
    ).toEqual([500, 404]);
  });

  it('names no comment and no person in the report of a route that breaks', async () => {
    const breaks = () => HttpResponse.json({}, { status: 500 });
    server.use(
      http.delete(`${API}/comments/:commentId`, breaks),
      http.put(`${API}/people/:personId/block`, breaks)
    );

    await deleteCommentsByCommentId({ path: { commentId: 'c-1234' } });
    await putPeopleByPersonIdBlock({ path: { personId: 'bruno' } });

    const reports = mockPostHog.captureException.mock.calls.map(([error, context]) => [
      (error as Error).message,
      context.endpoint,
    ]);
    expect(reports).toEqual([
      ['HTTP 500: Internal Server Error - DELETE comments', 'comments'],
      ['HTTP 500: Internal Server Error - PUT comments', 'comments'],
    ]);
  });

  it('names no person when the connection fails either', async () => {
    const connection = jest.spyOn(global, 'fetch').mockRejectedValue(new TypeError('fetch failed'));

    const failure = await putPeopleByPersonIdBlock({
      path: { personId: 'bruno' },
      throwOnError: true,
    }).catch((error: unknown) => error);
    connection.mockRestore();

    expect((failure as { request: unknown }).request).toEqual({ url: 'comments', method: 'PUT' });
  });
});
