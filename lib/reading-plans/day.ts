/** A day of a plan: which one an address asks for, and the question its devotional closes with */

import type { PlanDay, Run } from './types';

/** The day in the address when the plan has it, or the one that is due */
export function dayAsked({ durationDays, dayDue }: Run, asked: string | undefined): number {
  const day = Number(asked);
  return Number.isInteger(day) && day >= 1 && day <= durationDays ? day : dayDue;
}

/** A quote that closes a devotional is its meditation, and is shown apart from the text */
export function splitMeditation(markdown: string): { body: string; meditation: string | null } {
  const blocks = markdown.trim().split(/\n\s*\n/);
  const last = blocks.at(-1) ?? '';
  if (blocks.length < 2 || !last.startsWith('>')) return { body: markdown, meditation: null };
  const meditation = last
    .split('\n')
    .map((line) => line.replace(/^>\s?/, '').trim())
    .filter(Boolean)
    .join(' ');
  return { body: blocks.slice(0, -1).join('\n\n'), meditation: meditation || null };
}

export const meditationOf = ({ devotional }: PlanDay) =>
  devotional && splitMeditation(devotional.text).meditation;
