import React, { useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@/components/common/button';
import { useTheme } from '@/hooks/use-theme';

interface FormSheetProps {
  title: string;
  saveTitle: string;
  /** Resolves once everything is saved, which closes the form. What it throws is shown, and the form stays as typed. */
  save: () => Promise<void>;
  /** While there is nothing to save, or it is not ready yet. */
  isSaveDisabled?: boolean;
  onClose: () => void;
  children: React.ReactNode;
}

export function FormSheet({ title, saveTitle, save, isSaveDisabled, onClose, children }: FormSheetProps) {
  const { colors, typography } = useTheme();
  const insets = useSafeAreaInsets();
  const [problem, setProblem] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  // Two quick taps both arrive before the button is drawn disabled.
  const saving = useRef(false);

  const pressSave = async () => {
    if (saving.current) return;
    saving.current = true;
    setIsSaving(true);
    setProblem(null);
    try {
      await save();
      onClose();
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'Could not save this. Try again.');
    }
    saving.current = false;
    setIsSaving(false);
  };

  return (
    <Modal visible animationType="slide" onRequestClose={() => { if (!saving.current) onClose(); }}>
      {/* The space for the clock is outside the scrolling part, so that nothing slides under the clock. */}
      <KeyboardAvoidingView
        // The iPhone's ScrollView makes room for the keyboard itself (automaticallyAdjustKeyboardInsets).
        enabled={Platform.OS === 'android'}
        behavior="padding"
        style={[styles.sheet, { backgroundColor: colors.background, paddingTop: insets.top }]}
      >
        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
        >
          <Text accessibilityRole="header" style={[typography.title1, { color: colors.textPrimary }]}>{title}</Text>
          {children}
          {problem && <Text accessibilityRole="alert" style={[typography.body, { color: colors.dangerText }]}>{problem}</Text>}
          <View style={styles.actions}>
            <Button title="Cancel" variant="outline" disabled={isSaving} onPress={onClose} style={styles.action} />
            <Button title={saveTitle} isLoading={isSaving} disabled={isSaveDisabled} onPress={() => { void pressSave(); }} style={styles.action} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

interface FormFieldProps extends Omit<React.ComponentProps<typeof TextInput>, 'style' | 'accessibilityLabel'> {
  label: string;
}

export function FormField({ label, ...input }: FormFieldProps) {
  const { colors, typography, radii } = useTheme();
  return (
    <View style={styles.field}>
      <Text style={[typography.headline, { color: colors.textPrimary }]}>{label}</Text>
      <TextInput
        {...input}
        accessibilityLabel={label}
        style={[typography.body, styles.input, { color: colors.textPrimary, backgroundColor: colors.surface, borderColor: colors.textSecondary, borderRadius: radii.md }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1 },
  content: { flexGrow: 1, paddingTop: 20, paddingHorizontal: 16, gap: 16 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 8 },
  action: { flex: 1, minHeight: 48 },
  field: { gap: 6 },
  input: { minHeight: 48, borderWidth: 1, paddingHorizontal: 12 },
});
