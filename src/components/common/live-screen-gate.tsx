import React from 'react';
import { ScrollView, Text, Pressable, StyleSheet } from 'react-native';
import { Redirect, router, useCanGoBack } from 'expo-router';
import { ScreenWrapper } from '@/components/common/screen-wrapper';
import { useAuth } from '@/context/auth-context';
import { agentScreen, liveScreen } from '@/context/auth-state';
import { AgentScreen } from '@/components/live/agent-screen';
import { MyProfile } from '@/components/live/my-profile';

export function LiveScreenGate({ navigator, name, params, children }: {
  navigator: 'root' | 'tabs'; name: string; params?: object; children: React.ReactElement;
}) {
  const auth = useAuth();
  const canGoBack = useCanGoBack();
  const content = liveScreen(auth, navigator, name);
  if (content === 'connected') return children;
  if (content === 'signIn') return <Redirect href="/(auth)/sign-in" />;
  if (content === 'operations') return <Redirect href="/operations-required" />;
  const agentScreenName = agentScreen(auth.session, navigator, name);
  if (content === 'agent' && agentScreenName) return <AgentScreen name={agentScreenName} params={params} />;
  if (content === 'account') return <MyProfile isTab={navigator === 'tabs'} />;
  // Opened cold from a link there is nothing to go back to and no tab bar.
  const needsHomeButton = navigator === 'root' && !canGoBack;
  return (
    <ScreenWrapper>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>Not available yet</Text>
        <Text style={styles.message}>This part of the app is not connected to your studio yet. Use the WedTrack website for now.</Text>
        {needsHomeButton && (
          <Pressable accessibilityRole="button" style={styles.button} onPress={() => router.replace('/(tabs)')}>
            <Text style={styles.buttonText}>Home</Text>
          </Pressable>
        )}
      </ScrollView>
    </ScreenWrapper>
  );
}

export function StartupErrorScreen() {
  const { startupError, retryStartup, startInLiveMode } = useAuth();
  return (
    <ScreenWrapper>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>Could not start the app</Text>
        <Text accessibilityRole="alert" style={styles.message}>{startupError}</Text>
        <Pressable accessibilityRole="button" style={styles.button} onPress={() => { void retryStartup(); }}>
          <Text style={styles.buttonText}>Retry</Text>
        </Pressable>
        <Pressable accessibilityRole="button" style={styles.button} onPress={() => { void startInLiveMode(); }}>
          <Text style={styles.buttonText}>Continue in live mode</Text>
        </Pressable>
      </ScrollView>
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, justifyContent: 'center', padding: 24, paddingBottom: 140, gap: 16 },
  title: { color: '#111827', fontSize: 24, fontWeight: '600' },
  message: { color: '#374151', fontSize: 16, lineHeight: 24 },
  button: { minHeight: 48, minWidth: 48, padding: 14, backgroundColor: '#111827', borderRadius: 12, alignItems: 'center' },
  buttonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '600' },
});
