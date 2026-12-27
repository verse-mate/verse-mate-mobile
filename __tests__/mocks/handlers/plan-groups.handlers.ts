import { HttpResponse, http } from 'msw';
import type {
  GetPlanGroupsByGroupIdDaysByDayCommentsResponse,
  GetPlanGroupsByGroupIdResponse,
  GetPlanGroupsInvitationsByCodeResponse,
  PostPlanGroupsInvitationsByCodeJoinResponse,
  PostPlanGroupsResponse,
} from '../../../src/api/generated/types.gen';
import { mockCommentsServer } from './comments.handlers';
import {
  activeMockRun,
  addDays,
  apiError,
  finishedMockDays,
  invalidBearer,
  mockAccount,
  mockPlan,
  mockRunIn,
  mockRunRemovedFrom,
  openMockRun,
  ownRun,
  toRun,
} from './reading-plans.handlers';

const BASE = 'http://localhost:4000/plan-groups';
const MOST_PEOPLE = 5;
const FURTHEST_FIRST_DAY = 14;

type SharedPlan = GetPlanGroupsByGroupIdResponse;
type Reader = SharedPlan['people'][number];
type Comment = GetPlanGroupsByGroupIdDaysByDayCommentsResponse['comments'][number];

type StoredGroup = {
  id: string;
  slug: string;
  startDate: string;
  hostId: string;
  code: string;
  people: Reader[];
  comments: { day: number; comment: Comment }[];
};

type Server = {
  groups: StoredGroup[];
  you: Pick<Reader, 'first_name' | 'full_name' | 'picture'>;
  sharingAllowed: boolean;
  commentsOn: boolean;
  newAccount: boolean;
  removedByYou: string[];
  deletedCommentsIn: string[];
};

const fresh = (): Server => ({
  groups: [],
  you: { first_name: 'Ana', full_name: 'Ana Souza', picture: null },
  sharingAllowed: true,
  commentsOn: true,
  newAccount: false,
  removedByYou: [],
  deletedCommentsIn: [],
});

export const mockGroupsServer: Server = fresh();

let nextNumber = 1;

export function resetMockPlanGroups(): void {
  Object.assign(mockGroupsServer, fresh());
  nextNumber = 1;
}

const uuid = (kind: number, n: number) =>
  `00000000-0000-4000-${kind}000-${String(n).padStart(12, '0')}`;

export const mockFriend = (name: string, over: Partial<Reader> = {}): Reader => ({
  id: `friend-${name.toLowerCase()}`,
  first_name: name,
  full_name: `${name} Lima`,
  picture: null,
  hidden: false,
  you: false,
  host: false,
  finished_days: [],
  ...over,
});

export function openMockGroup(
  slug: string,
  startDate: string,
  people: Reader[],
  hostId = people[0].id
): StoredGroup {
  const n = nextNumber++;
  const group = {
    id: uuid(8, n),
    slug,
    startDate,
    hostId,
    code: `CODE${String(n).padStart(4, '2')}`,
    people,
    comments: [],
  };
  mockGroupsServer.groups.push(group);
  return group;
}

const youAs = (id: string): Reader => mockFriend('', { ...mockGroupsServer.you, id, you: true });

export function shareMockRun(
  owner: string,
  slug: string,
  startDate: string,
  friends: Reader[] = [],
  hostId = owner
) {
  const { run, badges } = openMockRun(owner, slug, startDate);
  const you = youAs(owner);
  const people = hostId === owner ? [you, ...friends] : [...friends, you];
  const group = openMockGroup(slug, startDate, people, hostId);
  run.groupId = group.id;
  return { run, badges, group };
}

export function writeMockComment(
  group: StoredGroup,
  day: number,
  author: Reader,
  text: string,
  over: Partial<Comment> = {}
): Comment {
  const { host: _host, finished_days: _days, ...person } = author;
  const n = nextNumber++;
  const comment: Comment = {
    id: uuid(9, n),
    person,
    text,
    sent_at: new Date(Date.UTC(2026, 0, 1, 12, n)).toISOString(),
    status: 'published',
    ...over,
  };
  group.comments.push({ day, comment });
  return comment;
}

const lastDate = (group: StoredGroup) =>
  addDays(group.startDate, Number(mockPlan(group.slug)?.duration_days) - 1);

/** What this reader sees: nothing deleted, reported by them, or by someone they blocked */
const visibleIn = (group: StoredGroup) =>
  group.comments.filter(
    ({ comment: { id, person } }) =>
      !mockCommentsServer.deleted.includes(id) &&
      !(id in mockCommentsServer.commentReports) &&
      !mockCommentsServer.blocked.some((blocked) => blocked.id === person.id)
  );

function view(group: StoredGroup, account: string, today: string): SharedPlan {
  const room = group.people.length < MOST_PEOPLE && today <= lastDate(group);
  const run = mockRunIn(group.id);
  const counts = Map.groupBy(visibleIn(group), ({ day }) => day);
  return {
    id: group.id,
    slug: group.slug,
    start_date: group.startDate,
    host_id: group.hostId,
    people: group.people.map((person) => ({
      ...person,
      host: person.id === group.hostId,
      finished_days: person.you && run ? finishedMockDays(run) : person.finished_days,
    })),
    invite_code: room && group.hostId === account ? group.code : null,
    comments: mockGroupsServer.commentsOn
      ? [...counts].map(([day_number, day]) => ({ day_number, count: day.length }))
      : null,
  };
}

const noSuchGroup = () => apiError(404, 'NOT_FOUND', 'Shared plan not found');
const unavailable = () =>
  apiError(404, 'INVITE_UNAVAILABLE', 'This invitation is no longer available');
const full = () => apiError(409, 'GROUP_FULL', 'This group is full');
const done = () => HttpResponse.json({ success: true });

const byCode = (code: unknown) => mockGroupsServer.groups.find((group) => group.code === code);

function current(groupId: unknown) {
  const account = mockAccount();
  const group = mockGroupsServer.groups.find(({ id }) => id === groupId);
  return account && group?.people.some(({ id }) => id === account) ? { account, group } : null;
}

const leaveGroup = (group: StoredGroup, person: string) => {
  group.people = group.people.filter(({ id }) => id !== person);
  if (group.hostId === person && group.people[0]) group.hostId = group.people[0].id;
};

export const planGroupsHandlers = [
  http.post(BASE, async ({ request }) => {
    const account = mockAccount();
    if (!account) return invalidBearer();
    const { slug, start_date, today } = (await request.json()) as {
      slug: string;
      start_date: string;
      today: string;
    };
    if (!mockGroupsServer.sharingAllowed)
      return apiError(403, 'FEATURE_DISABLED', 'Reading with friends is not available yet');
    if (start_date < today || start_date > addDays(today, FURTHEST_FIRST_DAY))
      return apiError(400, 'START_DATE_OUT_OF_RANGE', 'Pick a first day up to 14 days ahead');
    if (!mockPlan(slug)) return apiError(404, 'NOT_FOUND', 'No reading plan has that name');
    const open = activeMockRun(account, slug);
    if (open)
      return apiError(409, 'PLAN_ALREADY_ACTIVE', 'You are already following this plan', {
        subscription_id: open.subscriptionId,
      });
    const { run, badges, group } = shareMockRun(account, slug, start_date);
    const body: PostPlanGroupsResponse = {
      group: view(group, account, today),
      run: toRun(run, today),
      badges_earned: badges,
    };
    return HttpResponse.json(body);
  }),

  http.post(`${BASE}/runs/:subscriptionId`, async ({ params, request }) => {
    const account = mockAccount();
    if (!account) return invalidBearer();
    const { today } = (await request.json()) as { today: string };
    const found = ownRun(account, params.subscriptionId);
    if ('refusal' in found) return found.refusal;
    const { run } = found;
    if (run.groupId)
      return apiError(409, 'ALREADY_SHARED', 'You are already reading this plan with friends');
    const group = openMockGroup(run.slug, run.startDate, [youAs(account)]);
    run.groupId = group.id;
    return HttpResponse.json(view(group, account, today));
  }),

  http.get(`${BASE}/invitations/:code`, ({ params }) => {
    const group = byCode(params.code);
    const plan = group && mockPlan(group.slug);
    if (!group || !plan) return unavailable();
    const body: GetPlanGroupsInvitationsByCodeResponse = {
      host_first_name: group.people.find(({ id }) => id === group.hostId)?.first_name ?? null,
      plan: {
        slug: plan.slug,
        title: plan.title,
        duration_days: plan.duration_days,
        cover_style: plan.cover_style,
      },
      start_date: group.startDate,
      people: group.people.length,
      state: group.people.length < MOST_PEOPLE ? 'open' : 'full',
    };
    return HttpResponse.json(body);
  }),

  http.post(`${BASE}/invitations/:code/join`, async ({ params, request }) => {
    const account = mockAccount();
    if (!account) return invalidBearer();
    const { today } = (await request.json()) as { today: string };
    const group = byCode(params.code);
    if (!group) return unavailable();
    const answer = (body: Pick<PostPlanGroupsInvitationsByCodeJoinResponse, 'run' | 'joined'>) => {
      const joined: PostPlanGroupsInvitationsByCodeJoinResponse = {
        group: view(group, account, today),
        badges_earned: [],
        new_account: mockGroupsServer.newAccount,
        ...body,
      };
      return HttpResponse.json(joined);
    };
    const inside = mockRunIn(group.id);
    if (inside) return answer({ run: toRun(inside, today), joined: false });
    if (group.people.length >= MOST_PEOPLE) return full();
    const own = activeMockRun(account, group.slug);
    if (own?.groupId)
      return apiError(409, 'IN_ANOTHER_GROUP', 'You are reading this plan with other friends', {
        group_id: own.groupId,
      });
    const run = own ?? openMockRun(account, group.slug, group.startDate).run;
    run.startDate = group.startDate;
    run.groupId = group.id;
    run.countsFrom = Number(toRun(run, today).day_due);
    group.people.push(youAs(account));
    return answer({ run: toRun(run, today), joined: true });
  }),

  http.get(`${BASE}/:groupId`, ({ params, request }) => {
    const found = current(params.groupId);
    if (!found) return noSuchGroup();
    const today = new URL(request.url).searchParams.get('today') ?? '';
    return HttpResponse.json(view(found.group, found.account, today));
  }),

  http.get(`${BASE}/:groupId/days/:day/comments`, ({ params }) => {
    const found = current(params.groupId);
    if (!found || !mockGroupsServer.commentsOn)
      return apiError(404, 'NOT_FOUND', 'There is no such conversation');
    const body: GetPlanGroupsByGroupIdDaysByDayCommentsResponse = {
      comments: visibleIn(found.group)
        .filter(({ day }) => day === Number(params.day))
        .map(({ comment }) => comment),
    };
    return HttpResponse.json(body);
  }),

  http.post(`${BASE}/:groupId/days/:day/comments`, async ({ params, request }) => {
    const found = current(params.groupId);
    if (!found || !mockGroupsServer.commentsOn)
      return apiError(404, 'NOT_FOUND', 'There is no such conversation');
    const { text } = (await request.json()) as { text: string };
    const you = youAs(found.account);
    return HttpResponse.json(writeMockComment(found.group, Number(params.day), you, text));
  }),

  http.post(`${BASE}/:groupId/leave`, async ({ params, request }) => {
    const found = current(params.groupId);
    if (!found) return noSuchGroup();
    const { delete_comments } = (await request.json()) as { delete_comments: boolean };
    if (delete_comments) mockGroupsServer.deletedCommentsIn.push(found.group.id);
    leaveGroup(found.group, found.account);
    const run = mockRunIn(found.group.id);
    if (run) run.groupId = null;
    return done();
  }),

  http.delete(`${BASE}/:groupId/members/:userId`, ({ params, request }) => {
    const found = current(params.groupId);
    if (!found) return noSuchGroup();
    if (found.group.hostId !== found.account)
      return apiError(403, 'NOT_THE_HOST', 'Only the person who started this plan can do that');
    leaveGroup(found.group, String(params.userId));
    mockGroupsServer.removedByYou.push(String(params.userId));
    const today = new URL(request.url).searchParams.get('today') ?? '';
    return HttpResponse.json(view(found.group, found.account, today));
  }),

  http.post(`${BASE}/removals/:groupId`, async ({ params, request }) => {
    const { delete_comments } = (await request.json()) as { delete_comments: boolean };
    const groupId = String(params.groupId);
    if (delete_comments) mockGroupsServer.deletedCommentsIn.push(groupId);
    const run = mockRunRemovedFrom(groupId);
    if (!run) return noSuchGroup();
    run.removedFrom = null;
    return done();
  }),

  http.post(`${BASE}/:groupId/invitation`, async ({ params, request }) => {
    const found = current(params.groupId);
    if (!found) return noSuchGroup();
    if (found.group.hostId !== found.account)
      return apiError(403, 'NOT_THE_HOST', 'Only the person who started this plan can do that');
    const { today } = (await request.json()) as { today: string };
    found.group.code = `NEWC${String(nextNumber++).padStart(4, '2')}`;
    return HttpResponse.json(view(found.group, found.account, today));
  }),
];
