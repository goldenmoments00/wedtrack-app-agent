import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@/components/common/button';
import { StateView } from '@/components/common/state-view';
import type { LiveRead } from '@/hooks/use-live-read';
import { useTheme } from '@/hooks/use-theme';

const TAB_BAR_SPACE = 120;

interface LivePageProps<T> {
  live: LiveRead<T>;
  /** Stays in view while the page loads or cannot load, such as the title and the month buttons. */
  header?: React.ReactNode;
  /** Also always in view, under the content. */
  footer?: React.ReactNode;
  /** Where the page sits: above the tab bar, or under the title bar of the stack. */
  place: 'tab' | 'stack';
  children: (data: T) => React.ReactNode;
}

export function LivePage<T>({ live, header, footer, place, children }: LivePageProps<T>) {
  const { data, error, readAgain } = live;
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();
  const [isPulled, setIsPulled] = useState(false);

  const refresh = async () => {
    setIsPulled(true);
    await readAgain();
    setIsPulled(false);
  };

  return (
    // The space for the clock is outside the scrolling part, so that nothing slides under the clock.
    <KeyboardAvoidingView
      // The iPhone's ScrollView makes room for the keyboard itself (automaticallyAdjustKeyboardInsets).
      enabled={Platform.OS === 'android'}
      behavior="padding"
      keyboardVerticalOffset={headerHeight}
      style={[styles.page, { backgroundColor: colors.background, paddingTop: place === 'tab' ? Math.max(insets.top, 14) : 0 }]}
    >
      <ScrollView
        contentContainerStyle={[styles.content, place === 'tab'
          ? { paddingTop: 6, paddingBottom: TAB_BAR_SPACE }
          : { paddingTop: 16, paddingBottom: insets.bottom + 32 }]}
        refreshControl={<RefreshControl refreshing={isPulled} onRefresh={() => { void refresh(); }} />}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        {header}
        {data === undefined && !error && <StateView type="loading" />}
        {data === undefined && error && (
          <View accessibilityRole="alert" style={styles.failure}>
            <StateView type="error" title="Could not load this" message={error.message} actionTitle="Try again" onAction={() => { void readAgain(); }} />
          </View>
        )}
        {data !== undefined && error && <ReadNotice message={`This may be out of date. ${error.message}`} onRetry={() => { void readAgain(); }} />}
        {data !== undefined && children(data)}
        {footer}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export function ReadNotice({ message, onRetry }: { message: string; onRetry: () => void }) {
  const { colors, typography, radii } = useTheme();
  return (
    <View accessibilityRole="alert" style={[styles.notice, { backgroundColor: colors.warningSubtle, borderColor: colors.warning, borderRadius: radii.md }]}>
      <Text style={[typography.callout, { color: colors.warningText, flex: 1 }]}>{message}</Text>
      <Button title="Try again" variant="outline" onPress={onRetry} />
    </View>
  );
}

export function PageTitle({ title, message }: { title: string; message?: string }) {
  const { colors, typography } = useTheme();
  return (
    <View style={styles.title}>
      <Text accessibilityRole="header" style={[typography.title1, { color: colors.textPrimary }]}>{title}</Text>
      {message && <Text style={[typography.subhead, { color: colors.textSecondary, marginTop: 2 }]}>{message}</Text>}
    </View>
  );
}

export function SectionTitle({ title }: { title: string }) {
  const { colors, typography } = useTheme();
  return <Text accessibilityRole="header" style={[typography.title2, styles.section, { color: colors.textPrimary }]}>{title}</Text>;
}

export function EmptyNote({ children }: { children: string }) {
  const { colors, typography, radii } = useTheme();
  return (
    <View style={[styles.empty, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg }]}>
      <Text style={[typography.body, { color: colors.textSecondary }]}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: 16 },
  failure: { flexGrow: 1 },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderWidth: 1, marginVertical: 12 },
  title: { marginBottom: 14 },
  section: { marginTop: 22, marginBottom: 10 },
  empty: { padding: 16, borderWidth: 1 },
});
