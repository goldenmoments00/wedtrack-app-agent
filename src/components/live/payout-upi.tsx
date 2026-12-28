import React, { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/common/button';
import type { LiveRead } from '@/hooks/use-live-read';
import { useTheme } from '@/hooks/use-theme';
import { myProfile } from '@/services/live-auth-runtime';
import { isUpiId } from '@/services/my-profile';
import type { PayoutUpi } from '@/services/my-profile';
import { dayLabel, indianDay } from '@/services/studio-calendar';
import { FormField, FormSheet } from './form-sheet';
import { ReadNotice, SectionTitle } from './live-page';

const MAX_NAME_LENGTH = 100;
const MAX_PASSWORD_LENGTH = 256;

export function PayoutUpiSection({ payout }: { payout: LiveRead<PayoutUpi | undefined> }) {
  const { colors, typography, radii } = useTheme();
  const [isEditing, setIsEditing] = useState(false);
  const { data: saved, error, readAgain } = payout;
  const problem = saved ? 'Your payout UPI may be out of date.' : 'Could not load your payout UPI.';
  return (
    <>
      <SectionTitle title="Payout UPI" />
      {error && <ReadNotice message={`${problem} ${error.message}`} onRetry={() => { void readAgain(); }} />}
      {!saved && !error && <Text style={[typography.body, { color: colors.textSecondary }]}>Loading...</Text>}
      {saved && (
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg }]}>
          <Text selectable style={[typography.title3, { color: colors.textPrimary }]}>{saved.upiId ?? 'Not added yet'}</Text>
          {saved.upiName && <Text style={[typography.body, { color: colors.textPrimary }]}>{saved.upiName}</Text>}
          <Text style={[typography.subhead, { color: colors.textSecondary }]}>
            {saved.changedAt ? `Changed on ${dayLabel(indianDay(new Date(saved.changedAt)))}` : 'Add it, so that this studio knows where to pay you.'}
          </Text>
          <Button title={saved.upiId ? 'Change payout UPI' : 'Add payout UPI'} variant="outline" onPress={() => setIsEditing(true)} />
        </View>
      )}
      {saved && isEditing && <PayoutUpiForm saved={saved} onSaved={readAgain} onClose={() => setIsEditing(false)} />}
    </>
  );
}

function PayoutUpiForm({ saved, onSaved, onClose }: { saved: PayoutUpi; onSaved: () => Promise<void>; onClose: () => void }) {
  const { colors, typography } = useTheme();
  const [upiId, setUpiId] = useState(saved.upiId ?? '');
  const [upiName, setUpiName] = useState(saved.upiName ?? '');
  const [currentPassword, setCurrentPassword] = useState('');
  // A save whose answer was lost may still have reached the studio.
  const wasSent = useRef(false);

  const save = async () => {
    if (!isUpiId(upiId.trim())) throw new Error('Enter a valid UPI ID, for example name@bank.');
    if (!upiName.trim()) throw new Error('Enter the name on the UPI account.');
    if (!currentPassword) throw new Error('Enter your WedTrack password.');
    wasSent.current = true;
    await myProfile.savePayoutUpi({ upiId: upiId.trim(), upiName: upiName.trim(), currentPassword });
    await onSaved();
    wasSent.current = false;
  };

  const close = () => {
    if (wasSent.current) void onSaved();
    onClose();
  };

  return (
    <FormSheet title="Payout UPI" saveTitle="Save payout UPI" save={save} onClose={close}>
      <Text style={[typography.subhead, { color: colors.textSecondary }]}>
        Only this studio pays you here. We email you when it changes.
      </Text>
      <FormField label="UPI ID" value={upiId} onChangeText={setUpiId} maxLength={100} inputMode="email" autoCapitalize="none" autoCorrect={false} />
      <FormField label="Name on the UPI account" value={upiName} onChangeText={setUpiName} maxLength={MAX_NAME_LENGTH} autoCapitalize="words" autoCorrect={false} />
      <FormField label="Your WedTrack password" value={currentPassword} onChangeText={setCurrentPassword} maxLength={MAX_PASSWORD_LENGTH} secureTextEntry autoComplete="current-password" autoCapitalize="none" />
    </FormSheet>
  );
}

const styles = StyleSheet.create({ card: { borderWidth: 1, padding: 16, gap: 8 } });
