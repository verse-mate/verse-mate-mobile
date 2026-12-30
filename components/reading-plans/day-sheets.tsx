/** The sheet of a plan's day: what can be done with the plan */

import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { DrawerWideButton } from '@/components/ui/DrawerWideButton';
import { drawerSpecs } from '@/theme/tokens';
import { ActionRow } from './rows';
import { Sheet } from './ui';

export function MenuSheet({
  onClose,
  onSettings,
  onInvite,
  onCatchUp,
  onStop,
}: {
  onClose: () => void;
  onSettings: () => void;
  onInvite?: () => void;
  onCatchUp?: () => void;
  onStop: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Sheet title={t('reading_plans.menu.title')} onClose={onClose}>
      <ActionRow
        icon="settings-outline"
        title={t('reading_plans.menu.settings')}
        onPress={onSettings}
        testID="plan-menu-settings"
      />
      {onInvite ? (
        <ActionRow
          icon="person-add-outline"
          title={t('reading_plans.friends.invite')}
          hint={t('reading_plans.friends.inviteHint')}
          onPress={onInvite}
          testID="plan-menu-invite"
        />
      ) : null}
      {onCatchUp ? (
        <ActionRow
          icon="calendar-outline"
          title={t('reading_plans.menu.catchUp')}
          hint={t('reading_plans.menu.catchUpHint')}
          onPress={onCatchUp}
          testID="plan-menu-catch-up"
        />
      ) : null}
      {/* Ends the plan: the app's delete pattern, red icon and label on the grey button, last */}
      <View style={styles.sheetAction}>
        <DrawerWideButton
          icon="stop-circle-outline"
          label={t('reading_plans.menu.stop')}
          destructive
          onPress={onStop}
          testID="plan-menu-stop"
        />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  sheetAction: { paddingTop: drawerSpecs.contentToActions },
});
