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
import { isGone, type Refusal, refusalOf } from '@/lib/comments/refusals';
import { lengthProblem } from '@/lib/comments/rules';
import { deleteCommentsByCommentId, postCommentsTerms } from '@/src/api/generated/sdk.gen';
import { announce } from '@/utils/announce';
import { takeFocus } from '@/utils/take-focus';
import { useOnce } from './use-once';

export type CommentAnswer = Exclude<Refusal['kind'], 'terms' | 'help'>;

type Attempt = { text: string; replaces?: string };

type Question = Attempt & { version: number; turn: number };

const KEEPS_THE_OLD_ONE: Refusal['kind'][] = ['stopped', 'tooMany', 'offline', 'failed'];

const NEW_ONE = 'new';

/** Answers whether the comment is gone, also when it was already deleted somewhere else */
const erase = (commentId: string): Promise<boolean> =>
  deleteCommentsByCommentId({ path: { commentId }, throwOnError: true }).then(() => true, isGone);

export function useSendComment({
  send,
  onChanged,
}: {
  /** Sends the text to the conversation. Rejects with the server's own answer */
  send: (text: string) => Promise<{ waiting: boolean }>;
  /** The conversation may have changed and is worth reading again. A promise is waited for */
  onChanged: () => unknown;
}) {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const { offerHelp, expectLateAnswer, timesClosed } = useHelpOffer();
  const [closedBefore] = useState(timesClosed);
  const box = useRef<TextInputInstance>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [answer, setAnswer] = useState<CommentAnswer | null>(null);
  const [refusedText, setRefusedText] = useState<string | null>(null);
  const [asked, setAsked] = useState<Question | null>(null);
  const [agreeing, setAgreeing] = useState<'busy' | 'failed' | null>(null);
  const agreementTurn = useRef(0);
  const alreadyTaken = useRef(new Set<string>());
  const { once, underWay } = useOnce();

  const problem = lengthProblem(draft);
  const unchanged = answer === 'refused' && draft.trim() === refusedText?.trim();

  const putBack = (text: string) =>
    setDraft((current) => {
      if (!current.trim()) return text;
      return current.includes(text) ? current : `${text}\n${current}`;
    });

  const attempt = (next: Attempt) => once(next.replaces ?? NEW_ONE, () => deliver(next));

  const deliver = async ({ text, replaces }: Attempt) => {
    setSending(true);
    setAnswer(null);
    announce(t('comments.box.checking'));
    const refusal = await send(text).then(
      ({ waiting }) => {
        if (waiting) expectLateAnswer();
        announce(t(waiting ? 'comments.status.waiting' : 'comments.box.sent'));
        return null;
      },
      (error: unknown) => refusalOf(error)
    );
    setSending(false);
    if (refusal?.kind === 'terms') {
      agreementTurn.current += 1;
      setAsked({ text, replaces, version: refusal.version, turn: agreementTurn.current });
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
    const replaced = refusal && KEEPS_THE_OLD_ONE.includes(refusal.kind) ? undefined : replaces;
    if (replaced) {
      alreadyTaken.current.add(replaced);
      await erase(replaced);
    }
    const conversation = onChanged();
    if (replaced) await conversation;
  };

  const stillOpen = ({ turn }: Question) => turn === agreementTurn.current;

  const recordAgreement = async (question: Question) => {
    setAgreeing('busy');
    const refusal = await postCommentsTerms({
      body: { version: question.version },
      throwOnError: true,
    }).then(
      () => null,
      (error: unknown) => refusalOf(error)
    );
    if (!stillOpen(question)) return;
    if (!refusal) {
      setAgreeing(null);
      setAsked(null);
      void attempt(question);
      return;
    }
    if (refusal.kind === 'terms') setAsked({ ...question, version: refusal.version });
    setAgreeing('failed');
  };

  const agree = async () => {
    if (asked && stillOpen(asked))
      await once(`agreement-${asked.turn}`, () => recordAgreement(asked));
  };

  /** What was on its way counts for nothing from the first moment, not once the sheet is gone */
  const agreementClosing = () => {
    agreementTurn.current += 1;
  };

  const closeAgreement = () => {
    setAsked(null);
    setAgreeing(null);
    requestAnimationFrame(() => takeFocus(box.current));
  };

  const takeAway = async (id: string) => {
    if (!(await erase(id))) showToast(t('comments.status.discardFailed'), { kind: 'error' });
    await onChanged();
  };

  const discard = ({ id }: Comment) => void once(id, () => takeAway(id));

  const sendAgain = (comment: Comment) => {
    if (alreadyTaken.current.has(comment.id)) discard(comment);
    else void attempt({ text: comment.text, replaces: comment.id });
  };

  const edit = ({ id, text }: Comment) =>
    void once(id, () => {
      putBack(text);
      box.current?.focus();
      return takeAway(id);
    });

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
      close: closeAgreement,
      closing: agreementClosing,
    },
    own: {
      busy: (id: string) => sending || underWay.includes(id),
      onSendAgain: sendAgain,
      onEdit: edit,
      onDiscard: discard,
    },
  };
}

export type SendComment = ReturnType<typeof useSendComment>;
