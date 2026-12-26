/**
 * Everything that can happen between writing a comment and seeing it in the conversation.
 *
 * The server checks each comment before anyone else sees it, and answers in one of several ways.
 * The text stays in the box unless the comment was taken: published, waiting to be checked, or
 * answered with an offer of help. A comment sent again replaces the one it came from as soon as
 * the server has an answer for it.
 */

import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, type TextInputInstance } from 'react-native';
import { useHelpOffer } from '@/contexts/HelpOfferContext';
import { useToast } from '@/contexts/ToastContext';
import type { Comment } from '@/lib/comments/comment';
import { type Refusal, refusalOf } from '@/lib/comments/refusals';
import { lengthProblem } from '@/lib/comments/rules';
import { deleteCommentsByCommentId, postCommentsTerms } from '@/src/api/generated/sdk.gen';
import { announce } from '@/utils/announce';
import { takeFocus } from '@/utils/take-focus';

export type CommentAnswer = Exclude<Refusal['kind'], 'terms' | 'help'>;

type Attempt = { text: string; replaces?: string };

const KEEPS_THE_OLD_ONE: Refusal['kind'][] = ['terms', 'stopped', 'tooMany', 'offline', 'failed'];

const erase = (commentId: string) =>
  deleteCommentsByCommentId({ path: { commentId }, throwOnError: true });

export function useSendComment({
  send,
  onChanged,
}: {
  /** Sends the text to the conversation. Rejects with the server's own answer */
  send: (text: string) => Promise<{ waiting: boolean }>;
  /** The conversation may have changed and is worth reading again */
  onChanged: () => void;
}) {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const { offerHelp, setWaiting, timesClosed } = useHelpOffer();
  const [closedBefore] = useState(timesClosed);
  const box = useRef<TextInputInstance>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [answer, setAnswer] = useState<CommentAnswer | null>(null);
  const [refusedText, setRefusedText] = useState<string | null>(null);
  const [asked, setAsked] = useState<(Attempt & { version: number }) | null>(null);
  const [agreeing, setAgreeing] = useState<'busy' | 'failed' | null>(null);

  const problem = lengthProblem(draft);
  const unchanged = answer === 'refused' && draft.trim() === refusedText?.trim();

  const putBack = (text: string) =>
    setDraft((current) => (current.trim() ? `${text}\n${current}` : text));

  const attempt = async ({ text, replaces }: Attempt) => {
    setSending(true);
    setAnswer(null);
    announce(t('comments.box.checking'));
    const refusal = await send(text).then(
      ({ waiting }) => {
        if (waiting) setWaiting(true);
        announce(t(waiting ? 'comments.status.waiting' : 'comments.box.sent'));
        return null;
      },
      (error: unknown) => refusalOf(error)
    );
    setSending(false);
    if (replaces && (!refusal || !KEEPS_THE_OLD_ONE.includes(refusal.kind))) {
      await erase(replaces).catch(() => {});
    }
    if (refusal?.kind === 'terms') {
      setAsked({ text, replaces, version: refusal.version });
      return;
    }
    if (!refusal || refusal.kind === 'help') {
      if (!replaces) setDraft('');
      if (refusal) offerHelp();
    } else {
      if (refusal.kind === 'refused') {
        setRefusedText(text);
        if (replaces) putBack(text);
      }
      setAnswer(refusal.kind);
    }
    onChanged();
  };

  const agree = async () => {
    if (!asked || agreeing === 'busy') return;
    setAgreeing('busy');
    const refusal = await postCommentsTerms({
      body: { version: asked.version },
      throwOnError: true,
    }).then(
      () => null,
      (error: unknown) => refusalOf(error)
    );
    if (!refusal) {
      setAgreeing(null);
      setAsked(null);
      await attempt(asked);
      return;
    }
    if (refusal.kind === 'terms') setAsked({ ...asked, version: refusal.version });
    setAgreeing('failed');
  };

  const discard = async ({ id }: Comment) => {
    const gone = await erase(id).then(
      () => true,
      () => false
    );
    if (!gone) showToast(t('comments.status.discardFailed'), { kind: 'error' });
    onChanged();
  };

  const submit = () => {
    const buttonDropsFocusWhenDisabled = Platform.OS === 'web';
    if (buttonDropsFocusWhenDisabled) takeFocus(box.current);
    return attempt({ text: draft });
  };

  return {
    box,
    draft,
    setDraft,
    problem,
    sending,
    answer,
    canSend: !sending && !problem && !unchanged && draft.length > 0,
    submit,
    helped: timesClosed > closedBefore,
    agreement: asked && {
      version: asked.version,
      busy: agreeing === 'busy',
      failed: agreeing === 'failed',
      agree,
      close: () => {
        setAsked(null);
        setAgreeing(null);
        requestAnimationFrame(() => takeFocus(box.current));
      },
    },
    own: {
      busy: sending,
      onSendAgain: ({ id, text }: Comment) => void attempt({ text, replaces: id }),
      onEdit: (comment: Comment) => {
        putBack(comment.text);
        box.current?.focus();
        void discard(comment);
      },
      onDiscard: (comment: Comment) => void discard(comment),
    },
  };
}

export type SendComment = ReturnType<typeof useSendComment>;
