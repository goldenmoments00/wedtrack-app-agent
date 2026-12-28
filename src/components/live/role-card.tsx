import React, { useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { randomUUID } from 'expo-crypto';
import { Button } from '@/components/common/button';
import { useTheme } from '@/hooks/use-theme';
import { createSubmissionKeys, readCount, roleState } from '@/services/agent-work';
import type { MyRole, RoleState, Shoot } from '@/services/agent-work';
import { agentWork } from '@/services/live-auth-runtime';
import { payText, ROLE_NAMES } from './shoot-card';

const THINGS = { PHOTO: 'photos', VIDEO: 'videos' } as const;

function explanation(state: RoleState, { role, submitted, count }: MyRole): string {
  const sent = `${(count ?? 0).toLocaleString('en-IN')} ${THINGS[role]}`;
  switch (state) {
    case 'off': return 'You are not working on this shoot in this role.';
    case 'early': return 'You can send your count from the day of the shoot.';
    case 'received': return submitted
      ? `You sent ${sent}. The studio has received the material, so only the studio can change it now.`
      : 'The studio has received the material.';
    case 'open': return submitted
      ? `You sent ${sent}. You can correct it until the studio receives the material.`
      : `How many ${THINGS[role]} did you take?`;
  }
}

interface RoleCardProps {
  shoot: Shoot;
  role: MyRole;
  today: string;
  /** The studio took or refused a count, so what is shown has changed. */
  onAnswered: () => Promise<void>;
}

export function RoleCard({ shoot, role, today, onAnswered }: RoleCardProps) {
  const { colors, typography, radii } = useTheme();
  const savedText = role.submitted ? String(role.count ?? '') : '';
  const [text, setText] = useState(savedText);
  const [lastSavedText, setLastSavedText] = useState(savedText);
  // The count can also change elsewhere. The box follows it, unless a number is being typed.
  if (savedText !== lastSavedText) {
    setLastSavedText(savedText);
    if (text === lastSavedText) setText(savedText);
  }
  const [message, setMessage] = useState<{ text: string; isError: boolean } | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [keys] = useState(() => createSubmissionKeys(randomUUID));
  // Two quick taps both arrive before the button is drawn disabled.
  const sending = useRef(false);
  const state = roleState(shoot, role, today);

  const send = async () => {
    if (sending.current) return;
    const count = readCount(text);
    if (count === null) {
      setMessage({ text: 'Enter a whole number, at most 1,00,000.', isError: true });
      return;
    }
    // "1,900" and "1900" are the same count, but only the second equals what the studio gives back.
    setText(String(count));
    sending.current = true;
    setIsSending(true);
    setMessage(null);
    try {
      await keys.send(role.role, count, key => agentWork.sendCount(shoot.eventId, role.role, count, key));
      setMessage({ text: 'Count sent to the studio.', isError: false });
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Could not send the count. Try again.', isError: true });
    }
    await onAnswered();
    sending.current = false;
    setIsSending(false);
  };

  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg }]}>
      <View style={styles.row}>
        <Text style={[typography.title3, { color: colors.textPrimary }]}>{ROLE_NAMES[role.role]}</Text>
        <Text style={[typography.headline, { color: colors.textPrimary }]}>My pay: {payText(role.amountPaise)}</Text>
      </View>
      <Text style={[typography.body, { color: colors.textSecondary }]}>{explanation(state, role)}</Text>
      {state === 'open' && (
        <View style={styles.row}>
          <TextInput
            accessibilityLabel={`Number of ${THINGS[role.role]}`}
            style={[typography.title3, styles.input, { color: colors.textPrimary, borderColor: colors.textSecondary, borderRadius: radii.md }]}
            value={text}
            onChangeText={setText}
            editable={!isSending}
            inputMode="numeric"
            maxLength={8}
          />
          <Button title={role.submitted ? 'Correct count' : 'Send count'} isLoading={isSending} onPress={() => { void send(); }} style={styles.send} />
        </View>
      )}
      {message && (
        <Text accessibilityRole="alert" style={[typography.body, { color: message.isError ? colors.dangerText : colors.successText }]}>{message.text}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, padding: 16, gap: 10, marginBottom: 10 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  input: { flex: 1, minWidth: 0, minHeight: 48, borderWidth: 1, paddingHorizontal: 12 },
  send: { minHeight: 48 },
});
