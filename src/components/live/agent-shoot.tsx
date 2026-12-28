import React, { useCallback, useState } from 'react';
import { Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useCanGoBack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Button } from '@/components/common/button';
import { useLiveRead } from '@/hooks/use-live-read';
import { useTheme } from '@/hooks/use-theme';
import type { ShootDetail } from '@/services/agent-work';
import { agentWork } from '@/services/live-auth-runtime';
import { dayLabel, indianDay, shootDay, shootTime } from '@/services/studio-calendar';
import { EmptyNote, LivePage, SectionTitle } from './live-page';
import { RoleCard } from './role-card';
import { ROLE_NAMES, ShootBadge } from './shoot-card';

function openLink(url: string) {
  Linking.openURL(url).catch(() => Alert.alert('Could not open this on your phone.'));
}

function call(phone: string) {
  openLink(`tel:${phone.replace(/[^\d+]/g, '')}`);
}

/** The studio types this link by hand, so only a web address is ever opened. */
function isWebAddress(link: string | null): link is string {
  return link !== null && /^https?:\/\//i.test(link);
}

export function AgentShoot({ eventId }: { eventId: string }) {
  const today = indianDay(new Date());
  const readShoot = useCallback(() => agentWork.shoot(eventId), [eventId]);
  const live = useLiveRead(readShoot, eventId);
  // Opened cold from a link there is nothing to go back to.
  const canGoBack = useCanGoBack();
  const header = canGoBack ? undefined : <Button title="Home" variant="outline" onPress={() => router.replace('/(tabs)')} style={styles.home} />;
  return (
    <LivePage live={live} place="stack" header={header}>
      {shoot => (
        <>
          <ShootFacts shoot={shoot} today={today} />
          <SectionTitle title="My work" />
          {shoot.roles.map(role => <RoleCard key={role.role} shoot={shoot} role={role} today={today} onAnswered={live.readAgain} />)}
          <SectionTitle title="Crew" />
          {shoot.crew.length === 0 && <EmptyNote>Nobody else is on this shoot yet.</EmptyNote>}
          {shoot.crew.map(({ id, role, name, phone }) => <Person key={`${role}-${id}`} name={name} detail={ROLE_NAMES[role]} phone={phone} />)}
        </>
      )}
    </LivePage>
  );
}

function ShootFacts({ shoot, today }: { shoot: ShootDetail; today: string }) {
  const { colors, typography, radii } = useTheme();
  const { locationLink, contactPhone } = shoot;
  const time = shootTime(shoot.eventDate);
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg }]}>
      <View style={styles.topRow}>
        <Text style={[typography.headline, { color: colors.textSecondary }]}>Booking #{shoot.orderNumber}</Text>
        <ShootBadge shoot={shoot} today={today} />
      </View>
      <Text accessibilityRole="header" style={[typography.title1, { color: colors.textPrimary }]}>{shoot.eventName}</Text>
      <Text style={[typography.body, { color: colors.textSecondary }]}>{shoot.clientName}</Text>
      <Fact icon="time-outline">{`${dayLabel(shootDay(shoot.eventDate))} · ${time ?? 'time not given'}`}</Fact>
      <Fact icon="location-outline">{[shoot.location, shoot.eventAddress].filter(Boolean).join(', ')}</Fact>
      <Fact icon="pricetag-outline">{shoot.package}</Fact>
      <View style={styles.actions}>
        {contactPhone && <Button title="Call the client" variant="secondary" style={styles.action} onPress={() => call(contactPhone)} />}
        {isWebAddress(locationLink) && <Button title="Open the map" variant="secondary" style={styles.action} onPress={() => openLink(locationLink)} />}
      </View>
    </View>
  );
}

function Fact({ icon, children }: { icon: React.ComponentProps<typeof Ionicons>['name']; children: string }) {
  const { colors, typography } = useTheme();
  if (!children) return null;
  return (
    <View style={styles.fact}>
      <Ionicons name={icon} size={18} color={colors.warningText} />
      <Text style={[typography.body, styles.factText, { color: colors.textPrimary }]}>{children}</Text>
    </View>
  );
}

function Person({ name, detail, phone }: { name: string; detail: string; phone: string | null }) {
  const { colors, typography, radii } = useTheme();
  return (
    <View style={[styles.person, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg }]}>
      <View style={styles.factText}>
        <Text style={[typography.headline, { color: colors.textPrimary }]}>{name}</Text>
        <Text style={[typography.subhead, { color: colors.textSecondary }]}>{detail}</Text>
      </View>
      {phone && (
        <Pressable accessibilityRole="button" accessibilityLabel={`Call ${name}`} onPress={() => call(phone)} style={[styles.call, { backgroundColor: colors.successText }]}>
          <Ionicons name="call" size={18} color="#FFFFFF" />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  home: { marginBottom: 12, alignSelf: 'flex-start' },
  card: { borderWidth: 1, padding: 16, gap: 8 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  fact: { flexDirection: 'row', gap: 8 },
  factText: { flex: 1 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  action: { flexGrow: 1 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, padding: 12, marginBottom: 10 },
  call: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
});
