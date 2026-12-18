import type { Note } from '@/types/notes';

const SAVING_PREFIX = 'saving-';
let savingCount = 0;

/** A new id for the copy of a note shown while it saves */
export function newSavingId(): string {
  savingCount += 1;
  return `${SAVING_PREFIX}${Date.now()}-${savingCount}`;
}

/** Whether a note is the copy shown while it saves, which has no id the server knows yet */
export const isNoteSaving = (note: Pick<Note, 'note_id'>) =>
  note.note_id.startsWith(SAVING_PREFIX);
