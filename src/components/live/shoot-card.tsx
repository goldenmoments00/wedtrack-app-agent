import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { StatusBadge } from '@/components/common/status-badge';
import { useTheme } from '@/hooks/use-theme';
import { roleState, shootState } from '@/services/agent-work';
import type { Shoot, ShootRole, ShootState } from '@/services/agent-work';
import { dayNumber, formatPaise, shootDay, shootTime, shortMonth } from '@/services/studio-calendar';

export const ROLE_NAMES: Record<ShootRole, string> = { PHOTO: 'Photo', VIDEO: 'Video' };

const STATE_BADGES: Record<ShootState, { label: string; variant: React.ComponentProps<typeof StatusBadge>['variant'] }> = {
  upcoming: { label: 'Coming up', variant: 'info' },
  today: { label: 'Today', variant: 'warning' },
  'needs-count': { label: 'Send count', variant: 'danger' },
  done: { label: 'Done', variant: 'success' },
  cancelled: { label: 'Cancelled', variant: 'neutral' },
  'off-crew': { label: 'Not on crew', variant: 'neutral' },
};

export function ShootBadge({ shoot, today }: { shoot: Shoot; today: string }) {
  const { label, variant } = STATE_BADGES[shootState(shoot, today)];
  return <StatusBadge label={label} variant={variant} />;
}

export function openShoot(eventId: string) {
  router.push({ pathname: '/events/[id]', params: { id: eventId } });
}

/** The API sends 0 also when the studio has not set an amount, so 0 is never shown as an agreed price. */
export function payText(amountPaise: number): string {
  return amountPaise === 0 ? 'Not set yet' : formatPaise(amountPaise);
}

export function ShootCard({ shoot, today }: { shoot: Shoot; today: string }) {
  const { colors, typography, radii } = useTheme();
  const day = shootDay(shoot.eventDate);
  const activeRoles = shoot.roles.filter(role => roleState(shoot, role, today) !== 'off');
  const place = [shootTime(shoot.eventDate), shoot.location].filter(Boolean).join(' · ');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint="Opens the shoot"
      onPress={() => openShoot(shoot.eventId)}
      style={({ pressed }) => [styles.card, { backgroundColor: pressed ? colors.surfaceSubtle : colors.surface, borderColor: colors.border, borderRadius: radii.lg }]}
    >
      <View style={[styles.date, { backgroundColor: colors.primarySubtle, borderRadius: radii.md }]}>
        <Text style={[typography.title2, { color: colors.warningText }]}>{dayNumber(day)}</Text>
        <Text style={[typography.footnote, { color: colors.warningText }]}>{shortMonth(day)}</Text>
      </View>
      <View style={styles.text}>
        <View style={styles.heading}>
          <Text numberOfLines={1} style={[typography.title3, styles.name, { color: colors.textPrimary }]}>{shoot.eventName}</Text>
          <ShootBadge shoot={shoot} today={today} />
        </View>
        <Text numberOfLines={1} style={[typography.subhead, { color: colors.textSecondary }]}>#{shoot.orderNumber} · {shoot.clientName}</Text>
        <Text numberOfLines={1} style={[typography.subhead, { color: colors.textSecondary }]}>{place}</Text>
        {activeRoles.length > 0 && (
          <View style={styles.pay}>
            {activeRoles.map(({ role, amountPaise }) => (
              <Text key={role} style={[typography.subhead, { color: colors.textPrimary }]}>{`${ROLE_NAMES[role]} · My pay: ${payText(amountPaise)}`}</Text>
            ))}
          </View>
        )}
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderWidth: 1, marginBottom: 10 },
  date: { width: 48, paddingVertical: 8, alignItems: 'center', alignSelf: 'flex-start' },
  text: { flex: 1, gap: 2 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { flex: 1 },
  pay: { marginTop: 4 },
});
