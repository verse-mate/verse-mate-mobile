import { HttpResponse, http } from 'msw';
import type {
  GetCommentsLateHelpResponse,
  GetPeopleBlockedResponse,
  PostCommentsByCommentIdReportsData,
  PostPeopleByPersonIdReportsData,
} from '../../../src/api/generated/types.gen';

const COMMENTS = 'http://localhost:4000/comments';
const PEOPLE = 'http://localhost:4000/people';

type BlockedPerson = GetPeopleBlockedResponse['people'][number];
type CommentReport = PostCommentsByCommentIdReportsData['body'];
type PersonReport = PostPeopleByPersonIdReportsData['body'];

export const mockBruno: BlockedPerson = {
  id: '00000000-0000-4000-9000-000000000002',
  first_name: 'Bruno',
  full_name: 'Bruno Lima',
  picture: null,
  hidden: false,
};

export const mockHiddenPerson: BlockedPerson = {
  id: '00000000-0000-4000-9000-000000000003',
  first_name: null,
  full_name: null,
  picture: null,
  hidden: true,
};

type Server = {
  termsVersion: number;
  agreedTo: number[];
  blocked: BlockedPerson[];
  lateHelp: string[];
  deleted: string[];
  commentReports: Record<string, CommentReport>;
  personReports: Record<string, PersonReport>;
  reportsLeft: number;
};

const REPORTS_A_DAY = 20;

const fresh = (): Server => ({
  termsVersion: 1,
  agreedTo: [],
  blocked: [],
  lateHelp: [],
  deleted: [],
  commentReports: {},
  personReports: {},
  reportsLeft: REPORTS_A_DAY,
});

export const mockCommentsServer: Server = fresh();

export function resetMockComments(): void {
  Object.assign(mockCommentsServer, fresh());
}

const done = () => HttpResponse.json({ success: true });

const refusal = (
  status: number,
  error: string,
  message: string,
  details?: Record<string, unknown>
) => HttpResponse.json({ error, message, ...(details ? { details } : {}) }, { status });

export const mockTooMany = () =>
  refusal(429, 'TOO_MANY', 'Too many in a short time, please try again later');

export const mockTermsRequired = () =>
  refusal(403, 'TERMS_REQUIRED', 'Agree to the current terms before commenting', {
    version: mockCommentsServer.termsVersion,
  });

export const mockRefused = () =>
  refusal(422, 'COMMENT_REFUSED', 'This comment cannot be published');

export const mockHelpOffered = () => refusal(422, 'COMMENT_HELP', 'This comment was not published');

export const mockStopped = () =>
  refusal(403, 'COMMENTING_STOPPED', 'Commenting is turned off for this account');

function report(keep: () => void) {
  if (mockCommentsServer.reportsLeft === 0) return mockTooMany();
  mockCommentsServer.reportsLeft -= 1;
  keep();
  return done();
}

export const commentsHandlers = [
  http.post(`${COMMENTS}/terms`, async ({ request }) => {
    const { version } = (await request.json()) as { version: number };
    if (version !== mockCommentsServer.termsVersion) return mockTermsRequired();
    mockCommentsServer.agreedTo.push(version);
    return done();
  }),

  http.get(`${COMMENTS}/late-help`, () => {
    const body: GetCommentsLateHelpResponse = { comments: mockCommentsServer.lateHelp };
    return HttpResponse.json(body);
  }),

  http.post(`${COMMENTS}/late-help/:commentId/shown`, ({ params }) => {
    mockCommentsServer.lateHelp = mockCommentsServer.lateHelp.filter(
      (id) => id !== params.commentId
    );
    return done();
  }),

  http.delete(`${COMMENTS}/:commentId`, ({ params }) => {
    const id = String(params.commentId);
    if (mockCommentsServer.deleted.includes(id)) {
      return refusal(404, 'NOT_FOUND', 'There is no such comment');
    }
    mockCommentsServer.deleted.push(id);
    return done();
  }),

  http.post(`${COMMENTS}/:commentId/reports`, async ({ params, request }) => {
    const body = (await request.json()) as CommentReport;
    return report(() => {
      mockCommentsServer.commentReports[String(params.commentId)] ??= body;
    });
  }),

  http.get(`${PEOPLE}/blocked`, () => {
    const body: GetPeopleBlockedResponse = { people: mockCommentsServer.blocked };
    return HttpResponse.json(body);
  }),

  http.put(`${PEOPLE}/:personId/block`, ({ params }) => {
    const { blocked } = mockCommentsServer;
    if (!blocked.some(({ id }) => id === params.personId)) {
      mockCommentsServer.blocked = [{ ...mockBruno, id: String(params.personId) }, ...blocked];
    }
    return done();
  }),

  http.delete(`${PEOPLE}/:personId/block`, ({ params }) => {
    mockCommentsServer.blocked = mockCommentsServer.blocked.filter(
      ({ id }) => id !== params.personId
    );
    return done();
  }),

  http.post(`${PEOPLE}/:personId/reports`, async ({ params, request }) => {
    const body = (await request.json()) as PersonReport;
    return report(() => {
      mockCommentsServer.personReports[String(params.personId)] = body;
    });
  }),
];
