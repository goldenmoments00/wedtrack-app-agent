import React, { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { requireOptionalNativeModule } from 'expo';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '@/context/auth-context';
import { LiveScreenGate, StartupErrorScreen } from '@/components/common/live-screen-gate';
import { authRoutes } from '@/context/auth-state';
import AuthLoadingScreen from '@/components/common/auth-loading';
import { DemoStoreProvider } from '@/context/demo-store-context';
import { useTheme } from '@/hooks/use-theme';

// Allow splash screen to hide naturally
SplashScreen.hideAsync().catch(() => {});

// Suppress the Expo developer menu floating action button (FAB gear)
try {
  const DevMenuPreferences = requireOptionalNativeModule('DevMenuPreferences');
  DevMenuPreferences?.setPreferencesAsync?.({
    showFloatingActionButton: false,
  })?.catch?.(() => {});
} catch {}

function RootNavigator() {
  const { colors } = useTheme();
  const auth = useAuth();
  const routes = authRoutes(auth);
  // Mounting a temporary route here would replace the initial URL before restore finishes.
  if (!routes) return <AuthLoadingScreen />;
  if (auth.startupError) return <StartupErrorScreen />;

  return (
    <Stack
      screenLayout={({ route, children }) => <LiveScreenGate navigator="root" name={route.name} params={route.params}>{children}</LiveScreenGate>}
      screenOptions={{
        headerStyle: { backgroundColor: colors.surface },
        headerTintColor: colors.textPrimary,
        headerTitleStyle: { fontWeight: '600' },
        contentStyle: { backgroundColor: colors.background },
        headerShadowVisible: false,
      }}
    >
      <Stack.Protected guard={routes.operations}>
        <Stack.Screen name="operations-required" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={routes.app}>
        <Stack.Screen name="index" options={{ headerShown: false }} />
        {/* The iPhone's back button on the next page shows this title. */}
        <Stack.Screen name="(tabs)" options={{ title: 'Home', headerShown: false }} />
        <Stack.Screen
          name="orders/create-wedding"
          options={{ title: 'New Wedding Booking', presentation: 'modal' }}
        />
        <Stack.Screen
          name="orders/create-occasion"
          options={{ title: 'New Occasion Booking', presentation: 'modal' }}
        />
        <Stack.Screen name="orders/[id]/index" options={{ title: 'Booking Detail' }} />
        <Stack.Screen name="events/[id]" options={{ title: 'Event & Crew' }} />
        <Stack.Screen name="review/[itemId]" options={{ title: 'Staff Media Review' }} />
        <Stack.Screen name="payments/index" options={{ title: 'Payment Ledger' }} />
        <Stack.Screen name="payroll/index" options={{ title: 'Staff Payroll' }} />
        <Stack.Screen name="team/index" options={{ title: 'Team Directory' }} />
        <Stack.Screen name="team/[id]" options={{ title: 'Member Profile & Rates' }} />
        <Stack.Screen name="settings/packages" options={{ title: 'Studio Packages' }} />
        <Stack.Screen name="settings/event-types" options={{ title: 'Event Types' }} />
        <Stack.Screen name="settings/activities" options={{ title: 'Activity Templates' }} />
        <Stack.Screen name="settings/studio" options={{ title: 'Studio Setup & Branding' }} />
        <Stack.Screen name="billing/index" options={{ title: 'Billing & Entitlements' }} />
        <Stack.Screen name="audit/index" options={{ title: 'Studio Activity Log' }} />
        <Stack.Screen name="profile/index" options={{ headerShown: false }} />
        <Stack.Screen name="gaps/index" options={{ title: 'Integration Gap Register' }} />
      </Stack.Protected>
      <Stack.Protected guard={routes.signIn}>
        <Stack.Screen name="(auth)/sign-in" options={{ title: 'Sign in', headerShown: false }} />
        <Stack.Screen name="(auth)/forgot-password" options={{ title: 'Reset Password' }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  useEffect(() => {
    SplashScreen.hideAsync();
  }, []);

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <AuthProvider>
        <DemoStoreProvider>
          <RootNavigator />
        </DemoStoreProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
