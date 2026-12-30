import { Stack } from 'expo-router';

/** The plans home is under every plan screen, also when a link opens it */
export const unstable_settings = { anchor: 'index' };

export default function PlansLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen
        name="streak"
        options={{ presentation: 'transparentModal', animation: 'none' }}
      />
    </Stack>
  );
}
