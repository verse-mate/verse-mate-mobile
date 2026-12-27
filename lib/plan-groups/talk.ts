/** What the people of a shared plan write to each other about one of its days */

import type { Comment } from '@/lib/comments/comment';
import { toPerson } from '@/lib/comments/person';
import { call } from '@/lib/reading-plans/progress-store';
import {
  getPlanGroupsByGroupIdDaysByDayComments,
  postPlanGroupsByGroupIdDaysByDayComments,
} from '@/src/api/generated/sdk.gen';
import type { PostPlanGroupsByGroupIdDaysByDayCommentsResponse } from '@/src/api/generated/types.gen';

const toComment = (comment: PostPlanGroupsByGroupIdDaysByDayCommentsResponse): Comment => ({
  id: comment.id,
  person: toPerson(comment.person),
  text: comment.text,
  sentAt: comment.sent_at,
  status: comment.status === 'unsent' ? 'notSent' : comment.status,
});

/** The oldest first */
export async function fetchDayTalk(groupId: string, day: number): Promise<Comment[]> {
  const { comments } = await call(() =>
    getPlanGroupsByGroupIdDaysByDayComments({ path: { groupId, day } })
  );
  return comments.map(toComment);
}

/** Rejects with the server's own answer, which says what is wrong with the comment */
export async function sendToDayTalk(groupId: string, day: number, text: string): Promise<Comment> {
  const { data } = await postPlanGroupsByGroupIdDaysByDayComments({
    path: { groupId, day },
    body: { text },
    throwOnError: true,
  });
  return toComment(data);
}
