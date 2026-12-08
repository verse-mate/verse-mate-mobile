import { Stack } from 'expo-router';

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
