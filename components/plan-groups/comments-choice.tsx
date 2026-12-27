/**
 * Asks before the reader leaves the people they read a plan with, and lets them take their
 * comments along. The choice changes what the button says and does.
 */

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { PickRow } from '@/components/reading-plans/rows';
import { usePalette } from '@/components/reading-plans/ui';
import { ConfirmationModal } from '@/components/ui/ConfirmationModal';
import type { IconName } from '@/components/ui/Icon';
import { controlSpecs, spacing } from '@/theme/tokens';
import { announce } from '@/utils/announce';

function DeleteCommentsRow({
  chosen,
  onChange,
}: {
  chosen: boolean;
  onChange: (chosen: boolean) => void;
}) {
  const { t } = useTranslation();
  const { colors } = usePalette();
  const line = (deleting: boolean) =>
    t(`reading_plans.friends.${deleting ? 'commentsGo' : 'commentsStay'}`);
  return (
    <View style={[styles.box, { backgroundColor: colors.card }]}>
      <PickRow
        many
        title={t('reading_plans.friends.deleteComments')}
        detail={line(chosen)}
        picked={chosen}
        onPress={() => {
          onChange(!chosen);
          announce(line(!chosen));
        }}
        testID="delete-comments"
      />
    </View>
  );
}

type Words = {
  title: string;
  message: string;
  confirm: string;
  /** The button's name once the comments go too */
  confirmDeleting: string;
  cancel?: string;
};

export function CommentsChoiceDialog({
  icon,
  words,
  gentle = false,
  onConfirm,
  onClose,
}: {
  icon: IconName;
  words: Words;
  /** What the button does with the comments kept is nothing to be warned about */
  gentle?: boolean;
  onConfirm: (deleteComments: boolean) => void;
  onClose: () => void;
}) {
  const [deleting, setDeleting] = useState(false);
  return (
    <ConfirmationModal
      visible
      masked
      stacked
      icon={icon}
      title={words.title}
      message={words.message}
      buttons={[
        {
          text: deleting ? words.confirmDeleting : words.confirm,
          style: gentle && !deleting ? 'default' : 'destructive',
          onPress: () => onConfirm(deleting),
          testID: 'comments-choice-confirm',
        },
        ...(words.cancel
          ? [
              {
                text: words.cancel,
                style: 'cancel' as const,
                onPress: onClose,
                testID: 'comments-choice-cancel',
              },
            ]
          : []),
      ]}
      onClose={onClose}
    >
      <DeleteCommentsRow chosen={deleting} onChange={setDeleting} />
    </ConfirmationModal>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: controlSpecs.radius, paddingHorizontal: spacing.lg },
});
