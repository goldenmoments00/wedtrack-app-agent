import React from 'react';
import { ActivityIndicator, Text, View, StyleSheet } from 'react-native';
import { ScreenWrapper } from '@/components/common/screen-wrapper';

export default function AuthLoadingScreen() {
  return (
    <ScreenWrapper>
      <View style={styles.content} accessibilityRole="progressbar" accessibilityLabel="Restoring session">
        <ActivityIndicator size="large" />
        <Text>Restoring your session…</Text>
      </View>
    </ScreenWrapper>
  );
}

const styles = StyleSheet.create({
  content: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16 },
});
