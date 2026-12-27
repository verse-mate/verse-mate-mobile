import { withoutInvitationCodes } from '@/lib/analytics/invitation-codes';

const CODE = 'c4r3a6jbengts9rp';
const at = new Date('2027-01-07T10:00:00Z');

const event = (properties: Record<string, unknown>, more = {}) =>
  ({ event: 'Application Opened', properties, timestamp: at, ...more }) as never;

it.each([
  [`https://app.versemate.org/join/${CODE}`, 'https://app.versemate.org/join'],
  [
    `https://app.versemate.org/join/${CODE}?utm_source=x#a`,
    'https://app.versemate.org/join?utm_source=x#a',
  ],
  [`versemate://join/${CODE}`, 'versemate://join'],
  [`versemate:///join/${CODE}.`, 'versemate:///join.'],
  [`/auth/login?returnTo=%2Fjoin%2F${CODE}`, '/auth/login?returnTo=%2Fjoin'],
  [`/plan-groups/invitations/${CODE}`, '/plan-groups/invitations/:code'],
  [
    `HTTP 500: Error - POST /plan-groups/invitations/${CODE}/join`,
    'HTTP 500: Error - POST /plan-groups/invitations/:code/join',
  ],
])('takes the code out of %s', (address, clean) => {
  expect(withoutInvitationCodes(event({ url: address }))).toEqual(event({ url: clean }));
});

it('looks everywhere in an event, and leaves the rest as it was', () => {
  const address = `/join/${CODE}`;
  expect(
    withoutInvitationCodes(
      event(
        {
          $exception_list: [
            { value: `No route for ${address}`, stacktrace: { frames: [address] } },
          ],
          people: 3,
          nothing: null,
          route: '/coach/learning/join-request',
          plan: '/plans/hope',
        },
        { $set_once: { first: address } }
      )
    )
  ).toEqual(
    event(
      {
        $exception_list: [{ value: 'No route for /join', stacktrace: { frames: ['/join'] } }],
        people: 3,
        nothing: null,
        route: '/coach/learning/join-request',
        plan: '/plans/hope',
      },
      { $set_once: { first: '/join' } }
    )
  );
});
