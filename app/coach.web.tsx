import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import { coachPortal } from '@/lib/coach/portal';

export default function CoachScreen() {
  const { t } = useTranslation();
  const portal = coachPortal(process.env.EXPO_PUBLIC_WEB_URL, { allowHttp: __DEV__ });
  const target = portal?.url.replace(/\?.*$/, '');

  useEffect(() => {
    if (target) window.location.replace(target);
  }, [target]);

  if (target) return null;
  return (
    <View style={styles.centered}>
      <Text>{t('menu.coaching_unavailable')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
