import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AchievementBadge } from '@/components/achievements/achievement-badge';
import type { LiveRead } from '@/hooks/use-live-read';
import { useTheme } from '@/hooks/use-theme';
import { knownBadges } from '@/services/my-profile';
import type { BadgeAward } from '@/services/my-profile';
import { dayLabel, indianDay } from '@/services/studio-calendar';
import { EmptyNote, ReadNotice, SectionTitle } from './live-page';

export function BadgesSection({ badges }: { badges: LiveRead<BadgeAward[] | undefined> }) {
  const { colors, typography, radii } = useTheme();
  const { data: awards, error, readAgain } = badges;
  const problem = awards ? 'Your badges may be out of date.' : 'Could not load your badges.';
  const shown = knownBadges(awards ?? []);
  return (
    <>
      <SectionTitle title="My badges" />
      {error && <ReadNotice message={`${problem} ${error.message}`} onRetry={() => { void readAgain(); }} />}
      {!awards && !error && <Text style={[typography.body, { color: colors.textSecondary }]}>Loading...</Text>}
      {awards && shown.length === 0 && <EmptyNote>No badges yet. Your studio gives them to you.</EmptyNote>}
      {shown.length > 0 && (
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg }]}>
          {shown.map(({ look, awardedAt, awardedByName }) => (
            <View key={look.code} accessible style={styles.badge}>
              <AchievementBadge achievement={look} />
              <View style={styles.words}>
                <Text style={[typography.headline, { color: colors.textPrimary }]}>{look.title}</Text>
                <Text style={[typography.subhead, { color: colors.textSecondary }]}>{look.subtitle}</Text>
                <Text style={[typography.subhead, { color: colors.textSecondary }]}>
                  {`From ${awardedByName} on ${dayLabel(indianDay(new Date(awardedAt)))}`}
                </Text>
              </View>
            </View>
          ))}
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, padding: 16, gap: 18 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  words: { flex: 1, gap: 2 },
});
