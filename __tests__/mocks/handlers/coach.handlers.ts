import { HttpResponse, http } from 'msw';

const BASE = 'http://localhost:4000/coach';

export const coachMeLeader = { isCoach: true, isAdmin: false, profile: null };
export const coachMeAdmin = { isCoach: false, isAdmin: true, profile: null };

export const coachHandlers = [
  http.get(`${BASE}/me`, () =>
    HttpResponse.json({ error: 'Forbidden', message: 'Not a coach' }, { status: 403 })
  ),
];
