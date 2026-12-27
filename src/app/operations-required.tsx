import React from 'react';
import { ScrollView, Text, Pressable, StyleSheet } from 'react-native';
import { ScreenWrapper } from '@/components/common/screen-wrapper';
import { useAuth } from '@/context/auth-context';

export default function OperationsRequiredScreen() {
  const { session, signOut } = useAuth();
  return (
    <ScreenWrapper>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>Use the WedTrack website</Text>
        <Text style={styles.message}>This app is for crew and editors for now. Use the website for your Operations workspace.</Text>
        <Text selectable style={styles.message}>{session?.name}</Text>
        <Text selectable style={styles.message}>{session?.studio.name}</Text>
        <Pressable accessibilityRole="button" style={styles.button} onPress={() => { void signOut(); }}>
          <Text style={styles.buttonText}>Sign out</Text>
        </Pressable>
      </ScrollView>
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, justifyContent: 'center', padding: 24, gap: 16 },
  title: { color: '#111827', fontSize: 24, fontWeight: '600' },
  message: { color: '#374151', fontSize: 16, lineHeight: 24 },
  button: { minHeight: 48, padding: 14, backgroundColor: '#111827', borderRadius: 12, alignItems: 'center' },
  buttonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '600' },
});
