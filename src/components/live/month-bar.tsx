import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/hooks/use-theme';
import { addMonths, monthLabel } from '@/services/studio-calendar';

export function MonthBar({ month, onChange }: { month: string; onChange: (month: string) => void }) {
  const { colors, typography, radii } = useTheme();
  const previous = addMonths(month, -1);
  const next = addMonths(month, 1);
  return (
    <View style={[styles.bar, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.xl }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Show ${monthLabel(previous)}`} style={styles.arrow} onPress={() => onChange(previous)}>
        <Ionicons name="chevron-back" size={20} color={colors.textPrimary} />
      </Pressable>
      <Text accessibilityLiveRegion="polite" style={[typography.title2, { color: colors.textPrimary }]}>{monthLabel(month)}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={`Show ${monthLabel(next)}`} style={styles.arrow} onPress={() => onChange(next)}>
        <Ionicons name="chevron-forward" size={20} color={colors.textPrimary} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderWidth: 1, padding: 4, marginBottom: 12 },
  arrow: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
});
