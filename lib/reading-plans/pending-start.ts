/**
 * What a signed-out reader asked for, done as soon as they are signed in: a plan to start, or an
 * invitation to join. Closing the sign-in drops it.
 */

let held: string | null = null;

const take = (wanted: string) => {
  if (held !== wanted) return false;
  held = null;
  return true;
};

export const holdPlanStart = (slug: string) => {
  held = `start:${slug}`;
};
export const takePlanStart = (slug: string) => take(`start:${slug}`);

export const holdJoin = (code: string) => {
  held = `join:${code}`;
};
export const takeJoin = (code: string) => take(`join:${code}`);

export const dropHeld = () => {
  held = null;
};
