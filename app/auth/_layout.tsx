/**
 * Auth Modal Stack Layout
 *
 * Modal stack for authentication screens (signup and login).
 * Presented as a modal, not part of main tab navigation.
 *
 * @see Task Group 6.2: Create auth modal stack layout
 */

import { Stack } from 'expo-router';
import { useTabletWindow } from '@/hooks/use-page-margin';

/**
 * Auth Layout Component
 *
 * Configures modal stack navigation between signup and login screens.
 * Modal presentation style allows dismissing to return to previous screen.
 */
export default function AuthLayout() {
  // On a tablet-sized window these screens are a dialog over the app (see AuthScreen): the page
  // behind has to show through, and Log In swaps to Create Account in place.
  const asDialog = useTabletWindow();
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        presentation: 'modal',
        animation: asDialog ? 'none' : 'slide_from_right',
        ...(asDialog && { contentStyle: { backgroundColor: 'transparent' } }),
      }}
    >
      <Stack.Screen
        name="signup"
        options={{
          title: 'Create Account',
        }}
      />
      <Stack.Screen
        name="login"
        options={{
          title: 'Log In',
        }}
      />
    </Stack>
  );
}
