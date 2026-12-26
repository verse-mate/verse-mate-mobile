/**
 * A report of a comment or of a person: the reason, the note and what became of it. The reason
 * and the note stay as they were when it was not sent, so the person can try again.
 */

import { useState } from 'react';
import type { Person } from '@/lib/comments/person';
import { isGone, refusalOf } from '@/lib/comments/refusals';
import { lengthOf, NOTE_LIMIT } from '@/lib/comments/rules';
import {
  postCommentsByCommentIdReports,
  postPeopleByPersonIdReports,
} from '@/src/api/generated/sdk.gen';
import type {
  PostCommentsByCommentIdReportsData,
  PostPeopleByPersonIdReportsData,
} from '@/src/api/generated/types.gen';
import { useOnce } from './use-once';

type CommentReport = PostCommentsByCommentIdReportsData['body'];
type PersonReport = PostPeopleByPersonIdReportsData['body'];

export type ReportReason = CommentReport['reason'] | PersonReport['reason'];

export type Reported =
  | { kind: 'comment'; comment: { id: string; text: string; person: Person } }
  | { kind: 'person'; person: Person };

const REASONS: Record<Reported['kind'], readonly ReportReason[]> = {
  comment: ['insult', 'hatred', 'sexual', 'violence', 'spam', 'worried', 'other'],
  person: ['name', 'picture', 'behavior'],
};

function deliver(about: Reported, body: { reason: ReportReason; note?: string }) {
  if (about.kind === 'person') {
    const path = { personId: about.person.id };
    return postPeopleByPersonIdReports({ path, body: body as PersonReport, throwOnError: true });
  }
  const path = { commentId: about.comment.id };
  return postCommentsByCommentIdReports({ path, body: body as CommentReport, throwOnError: true });
}

export function useReport({
  about,
  onSent,
  onGone,
}: {
  about: Reported;
  onSent: (reason: ReportReason) => void;
  /** The comment was deleted before the report arrived */
  onGone: () => void;
}) {
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<'offline' | 'failed' | null>(null);
  const written = lengthOf(note);
  const tooLong = written > NOTE_LIMIT;
  const { once } = useOnce();

  const deliverReport = async () => {
    if (!reason || tooLong) return;
    setSending(true);
    setFailure(null);
    const error: unknown = await deliver(about, {
      reason,
      ...(written > 0 ? { note: note.trim() } : {}),
    }).then(
      () => null,
      (answer: unknown) => answer
    );
    setSending(false);
    if (!error) onSent(reason);
    else if (about.kind === 'comment' && isGone(error)) onGone();
    else setFailure(refusalOf(error).kind === 'offline' ? 'offline' : 'failed');
  };

  const send = () => once('report', deliverReport);

  return {
    reasons: REASONS[about.kind],
    reason,
    setReason,
    note,
    setNote,
    written,
    tooLong,
    sending,
    failure,
    canSend: !!reason && !tooLong,
    send,
  };
}

export type Report = ReturnType<typeof useReport>;
