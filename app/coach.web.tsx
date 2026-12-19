import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { coachPortal } from '@/lib/coach/portal';

export default function CoachScreen() {
  const portal = coachPortal(process.env.EXPO_PUBLIC_WEB_URL, { allowHttp: __DEV__ });
  const target = portal?.url.replace(/\?.*$/, '');

  useEffect(() => {
    if (target) window.location.replace(target);
  }, [target]);

  if (target) return null;
  return (
    <View style={styles.centered}>
      <Text>Could not open the coaching portal.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
