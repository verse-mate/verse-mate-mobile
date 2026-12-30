/**
 * One comment in a conversation: who wrote it and when, the text, and, for its writer only, what
 * happened to it when it is not published. A web address in the text is plain text.
 */

import { type ReactNode, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/Button';
import { text, usePalette } from '@/components/reading-plans/ui';
import { Icon, type IconName } from '@/components/ui/Icon';
import { Private } from '@/components/ui/Private';
import { Tappable } from '@/components/ui/Tappable';
import { useLargeText } from '@/hooks/use-large-text';
import { type Comment, type CommentStatus, commentTime } from '@/lib/comments/comment';
import { firstNameOf } from '@/lib/comments/person';
import { CONTACT, TERMS_URL } from '@/lib/comments/rules';
import { controlSpecs, fontWeights, iconSizes, interaction, spacing } from '@/theme/tokens';
import { announce } from '@/utils/announce';
import { openLink } from '@/utils/open-link';
import { PersonPicture } from './person-picture';
import { LinkRow, PageLink, TextLink } from './ui';

const FACE = 40;
const FACE_REACH = (interaction.minTapSize - FACE) / 2;

/** What the writer can do about a comment that nobody else sees */
export type OwnCommentActions = {
  busy: (commentId: string) => boolean;
  onSendAgain: (comment: Comment) => void;
  onEdit: (comment: Comment) => void;
  onDiscard: (comment: Comment) => void;
};

export function CommentBlock({
  comment,
  own,
  onPerson,
  onOptions,
}: {
  comment: Comment;
  own: OwnCommentActions;
  onPerson?: (comment: Comment) => void;
  onOptions?: (comment: Comment) => void;
}) {
  const { t, i18n } = useTranslation();
  const { colors } = usePalette();
  const large = useLargeText();
  const { person, status } = comment;
  const name = firstNameOf(person, t);
  const openPerson = person.you || !onPerson ? undefined : () => onPerson(comment);
  const seen = status === 'published';
  const announced = useRef(status);
  useEffect(() => {
    if (announced.current === status) return;
    announced.current = status;
    announce(t(seen ? 'comments.box.sent' : `comments.status.${status}`));
  }, [status, seen, t]);
  return (
    <Private style={styles.comment} testID={`comment-${comment.id}`}>
      <Tappable
        aria-hidden
        importantForAccessibility="no-hide-descendants"
        accessible={false}
        tabIndex={-1}
        disabled={!openPerson}
        onPress={openPerson}
        style={styles.face}
      >
        <PersonPicture person={person} size={FACE} />
      </Tappable>
      <View style={styles.words}>
        <View style={[styles.head, large && styles.headInLines]}>
          <Text
            numberOfLines={1}
            accessibilityRole={openPerson ? 'button' : undefined}
            accessibilityLabel={openPerson ? t('comments.optionsFor', { name }) : undefined}
            onPress={openPerson}
            style={[text.label, styles.name, { color: colors.textPrimary }]}
            testID={`comment-${comment.id}-person`}
          >
            {person.you ? t('comments.you') : name}
          </Text>
          <Text style={[text.caption, { color: colors.textSecondary }]}>
            {commentTime(comment.sentAt, i18n.language)}
          </Text>
        </View>
        <Text style={[text.body, { color: seen ? colors.textPrimary : colors.textSecondary }]}>
          {comment.text}
        </Text>
        <OwnStatus comment={comment} own={own} />
      </View>
      {onOptions ? (
        <Tappable
          accessibilityRole="button"
          accessibilityLabel={
            person.you ? t('comments.optionsForYours') : t('comments.optionsForComment', { name })
          }
          onPress={() => onOptions(comment)}
          style={styles.options}
          testID={`comment-${comment.id}-options`}
        >
          <Icon name="ellipsis-horizontal" size={iconSizes.control} color={colors.textSecondary} />
        </Tappable>
      ) : null}
    </Private>
  );
}

const ICONS: Record<Exclude<CommentStatus, 'published'>, IconName> = {
  waiting: 'time-outline',
  notSent: 'alert-circle-outline',
  refused: 'information-circle-outline',
  removed: 'information-circle-outline',
};

function OwnStatus({ comment, own }: { comment: Comment; own: OwnCommentActions }) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const { status } = comment;
  const busy = own.busy(comment.id);
  if (status === 'published') return null;
  const words = (
    <View style={styles.statusLine}>
      <Icon name={ICONS[status]} size={iconSizes.small} color={colors.textSecondary} />
      <Text style={[text.label, styles.statusWords, { color: colors.textSecondary }]}>
        {t(`comments.status.${status}`)}
      </Text>
    </View>
  );
  const rules = (
    <PageLink
      title={t('comments.communityRules')}
      url={TERMS_URL}
      testID={`comment-${comment.id}-rules`}
    />
  );
  const parts: Record<typeof status, ReactNode> = {
    waiting: null,
    notSent: (
      <Actions>
        <Button
          title={t('comments.status.sendAgain')}
          variant="quiet"
          disabled={busy}
          onPress={() => own.onSendAgain(comment)}
          testID={`comment-${comment.id}-send-again`}
        />
      </Actions>
    ),
    refused: (
      <>
        {rules}
        <Actions>
          <Button
            title={t('comments.status.edit')}
            variant="quiet"
            disabled={busy}
            onPress={() => own.onEdit(comment)}
            testID={`comment-${comment.id}-edit`}
          />
          <Button
            title={t('comments.status.discard')}
            variant="quiet"
            disabled={busy}
            onPress={() => own.onDiscard(comment)}
            testID={`comment-${comment.id}-discard`}
          />
        </Actions>
      </>
    ),
    removed: (
      <LinkRow>
        {rules}
        <TextLink
          title={CONTACT}
          onPress={() => void openLink(`mailto:${CONTACT}`)}
          testID={`comment-${comment.id}-contact`}
        />
      </LinkRow>
    ),
  };
  return (
    <View style={styles.status}>
      {words}
      {parts[status]}
    </View>
  );
}

function Actions({ children }: { children: ReactNode }) {
  return <View style={styles.actions}>{children}</View>;
}

const styles = StyleSheet.create({
  comment: { flexDirection: 'row', gap: spacing.md },
  face: { alignSelf: 'flex-start', padding: FACE_REACH, margin: -FACE_REACH },
  words: { flex: 1 },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingRight: controlSpecs.height - spacing.md,
  },
  headInLines: { flexWrap: 'wrap', columnGap: spacing.sm, rowGap: 0 },
  name: { fontWeight: fontWeights.semibold, flexShrink: 1 },
  options: {
    position: 'absolute',
    top: -spacing.md,
    right: -spacing.md,
    width: interaction.minTapSize,
    height: interaction.minTapSize,
    alignItems: 'center',
    justifyContent: 'center',
  },
  status: { gap: spacing.md },
  statusLine: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    paddingTop: spacing.sm,
  },
  statusWords: { flex: 1 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
});
