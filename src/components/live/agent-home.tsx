import React, { useCallback } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Button } from '@/components/common/button';
import { useAuth } from '@/context/auth-context';
import { useLiveRead } from '@/hooks/use-live-read';
import { useTheme } from '@/hooks/use-theme';
import type { Shoot } from '@/services/agent-work';
import { agentWork } from '@/services/live-auth-runtime';
import { dayLabel, formatPaise, indianDay, monthOf, shootDay, shootTime } from '@/services/studio-calendar';
import { EmptyNote, LivePage, ReadNotice, SectionTitle } from './live-page';
import { openShoot, ShootCard } from './shoot-card';

const COUNTS_ON_HOME = 3;
// Darker than the demo's orange: white text on it needs a contrast of 4.5.
const HERO_COLORS = ['#B93C00', '#CC4400'] as const;

async function readShoots() {
  const [upcoming, toCount] = await Promise.all([agentWork.upcomingShoots(), agentWork.shootsToCount(1)]);
  return { upcoming, toCount };
}

export function AgentHome() {
  const today = indianDay(new Date());
  const month = monthOf(today);
  const readPay = useCallback(() => agentWork.paySummary(month), [month]);
  const shoots = useLiveRead(readShoots, 'home');
  // Read apart from the shoots, so that one that fails does not hide the other.
  const pay = useLiveRead(readPay, month);
  const readBoth = async () => {
    await Promise.all([shoots.readAgain(), pay.readAgain()]);
  };
  const payProblem = pay.data ? 'What you earned this month may be out of date.' : 'Could not load what you earned this month.';
  // The page's own message covers the pay when nothing has loaded, or when an old figure is on the screen.
  const isSaidByPage = shoots.error && (!shoots.data || pay.data);
  const header = (
    <>
      <Hero today={today} nextShoot={shoots.data?.upcoming.items[0]} earnedPaise={pay.data?.earnedPaise} />
      {pay.error && !isSaidByPage && <ReadNotice message={`${payProblem} ${pay.error.message}`} onRetry={() => { void pay.readAgain(); }} />}
    </>
  );
  return (
    <LivePage live={{ ...shoots, readAgain: readBoth }} place="tab" header={header}>
      {({ upcoming, toCount }) => {
        const later = upcoming.items.slice(1);
        const hasMoreCounts = toCount.hasMore || toCount.items.length > COUNTS_ON_HOME;
        return (
          <>
            {toCount.items.length > 0 && <SectionTitle title="Counts to send" />}
            {toCount.items.slice(0, COUNTS_ON_HOME).map(shoot => <ShootCard key={shoot.eventId} shoot={shoot} today={today} />)}
            {hasMoreCounts && <Button title="See all counts to send" variant="outline" onPress={() => router.navigate('/orders')} />}
            <SectionTitle title="Coming up" />
            {upcoming.items.length === 0 && <EmptyNote>No shoots are planned for you yet.</EmptyNote>}
            {upcoming.items.length === 1 && <EmptyNote>Nothing else is planned after your next shoot.</EmptyNote>}
            {later.map(shoot => <ShootCard key={shoot.eventId} shoot={shoot} today={today} />)}
            {upcoming.hasMore && <Button title="See later shoots in the calendar" variant="outline" onPress={() => router.navigate('/work')} />}
          </>
        );
      }}
    </LivePage>
  );
}

function Hero({ today, nextShoot, earnedPaise }: { today: string; nextShoot?: Shoot; earnedPaise?: number }) {
  const { session } = useAuth();
  const { colors, typography, radii } = useTheme();
  const earned = earnedPaise === undefined ? null : formatPaise(earnedPaise);
  return (
    <LinearGradient colors={HERO_COLORS} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.hero, { borderRadius: radii.xl }]}>
      <View style={styles.heroRow}>
        <View style={styles.person}>
          <Text numberOfLines={1} style={[typography.title2, styles.onHero]}>{session?.name}</Text>
          <Text numberOfLines={1} style={[typography.subhead, styles.onHero]}>{session?.studio.name}</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={earned ? `Earned this month ${earned}. Open my pay` : 'Open my pay'}
          style={styles.pay}
          onPress={() => router.navigate('/schedule')}
        >
          <Text style={[typography.subhead, styles.onHero]}>Earned this month</Text>
          <View style={styles.amount}>
            <Text style={[typography.title1, styles.onHero]}>{earned ?? '—'}</Text>
            <Ionicons name="chevron-forward" size={18} color="#FFFFFF" />
          </View>
        </Pressable>
      </View>
      {nextShoot && (
        <Pressable accessibilityRole="button" accessibilityHint="Opens the shoot" onPress={() => openShoot(nextShoot.eventId)}
          style={[styles.next, { backgroundColor: colors.surface, borderRadius: radii.lg }]}>
          <View style={styles.person}>
            <Text style={[typography.subhead, { color: colors.warningText }]}>
              {shootDay(nextShoot.eventDate) === today ? 'Your shoot today' : 'Your next shoot'}
            </Text>
            <Text numberOfLines={1} style={[typography.title3, { color: colors.textPrimary }]}>{nextShoot.eventName} · {nextShoot.clientName}</Text>
            <Text numberOfLines={1} style={[typography.subhead, { color: colors.textSecondary }]}>
              {[dayLabel(shootDay(nextShoot.eventDate)), shootTime(nextShoot.eventDate)].filter(Boolean).join(' · ')}
            </Text>
            <Text numberOfLines={1} style={[typography.subhead, { color: colors.textSecondary }]}>{nextShoot.location}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
        </Pressable>
      )}
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  hero: { padding: 16, gap: 14 },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  person: { flex: 1, gap: 2 },
  onHero: { color: '#FFFFFF' },
  pay: { minHeight: 48, justifyContent: 'center', alignItems: 'flex-end' },
  amount: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  next: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12 },
});
