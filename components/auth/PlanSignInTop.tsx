import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { Icon } from '@/components/ui/Icon';
import { Private } from '@/components/ui/Private';
import { Tappable } from '@/components/ui/Tappable';
import { useTheme } from '@/contexts/ThemeContext';
import { useInvitation } from '@/hooks/plan-groups';
import { usePlanDetail } from '@/hooks/reading-plans/use-plan-progress';
import { invitationCodeOf, planSlugOf } from '@/lib/auth/return-to';
import { dropHeld } from '@/lib/reading-plans/pending-start';
import { fontSizes, iconSizes, lineHeights, radii } from '@/theme/tokens';

/** What the person gets by signing in: the plan they were starting, or the one they were invited to */
function useSignInNote(returnTo: string): { text: string; names?: boolean } | null {
  const { t } = useTranslation();
  const plan = usePlanDetail(planSlugOf(returnTo) ?? '').data;
  const invitation = useInvitation(invitationCodeOf(returnTo)).data;
  if (plan) return { text: t('reading_plans.plan.signInToStart', { plan: plan.title }) };
  if (!invitation) return null;
  const { host, plan: title } = invitation;
  return host
    ? { text: t('invitation.signIn.note', { name: host, plan: title }), names: true }
    : { text: t('invitation.signIn.noteNoName', { plan: title }) };
}

export function PlanSignInTop({ returnTo, testID }: { returnTo: string; testID: string }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const note = useSignInNote(returnTo);
  const Note = note?.names ? Private : View;

  const close = () => {
    dropHeld();
    if (router.canGoBack()) router.back();
    else router.replace(returnTo as never);
  };

  return (
    <View style={styles.top}>
      <Tappable
        onPress={close}
        accessibilityRole="button"
        accessibilityLabel={t('reading_plans.common.close')}
        style={styles.close}
        testID={testID}
      >
        <Icon name="close" size={iconSizes.header} color={colors.textPrimary} />
      </Tappable>
      {note ? (
        <Note
          style={[
            styles.note,
            { borderColor: colors.borderSecondary, backgroundColor: colors.backgroundElevated },
          ]}
        >
          <Icon name="calendar-outline" size={iconSizes.control} color={colors.textSecondary} />
          <Text style={[styles.noteText, { color: colors.textPrimary }]}>{note.text}</Text>
        </Note>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  top: { gap: 12, marginBottom: 16 },
  close: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: -10,
  },
  note: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 16,
    borderRadius: radii.lg,
    borderWidth: 1,
  },
  noteText: { flex: 1, fontSize: fontSizes.body, lineHeight: lineHeights.body },
});
