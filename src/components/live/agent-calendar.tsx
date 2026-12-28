import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useLiveRead } from '@/hooks/use-live-read';
import { useTheme } from '@/hooks/use-theme';
import { shootState } from '@/services/agent-work';
import type { Shoot, ShootState } from '@/services/agent-work';
import { agentWork } from '@/services/live-auth-runtime';
import { dayLabel, dayNumber, indianDay, monthGrid, monthLabel, monthOf, shootDay } from '@/services/studio-calendar';
import { EmptyNote, LivePage, PageTitle, SectionTitle } from './live-page';
import { MonthBar } from './month-bar';
import { ShootCard } from './shoot-card';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
/** First match wins on a day with several shoots. */
const DAY_KINDS: { label: string; color: string; states: ShootState[] }[] = [
  { label: 'Send count', color: '#B91C1C', states: ['needs-count'] },
  { label: 'Coming up', color: '#C2410C', states: ['today', 'upcoming'] },
  { label: 'Done', color: '#047857', states: ['done'] },
  { label: 'Cancelled', color: '#4B5563', states: ['cancelled', 'off-crew'] },
];

export function AgentCalendar() {
  const today = indianDay(new Date());
  const [month, setMonth] = useState(monthOf(today));
  const [chosenDay, setChosenDay] = useState<string | null>(null);
  const readMonth = useCallback(() => agentWork.monthShoots(month), [month]);
  const live = useLiveRead(readMonth, month);

  const changeMonth = (newMonth: string) => {
    setMonth(newMonth);
    setChosenDay(null);
  };

  const header = (
    <>
      <PageTitle title="My calendar" />
      <MonthBar month={month} onChange={changeMonth} />
    </>
  );
  return (
    <LivePage live={live} place="tab" header={header}>
      {shoots => {
        const shown = chosenDay ? shoots.filter(({ eventDate }) => shootDay(eventDate) === chosenDay) : shoots;
        return (
          <>
            <MonthGrid month={month} shoots={shoots} today={today} chosenDay={chosenDay}
              onChoose={day => setChosenDay(day === chosenDay ? null : day)} />
            <SectionTitle title={chosenDay ? dayLabel(chosenDay) : `All shoots in ${monthLabel(month)}`} />
            {shown.length === 0 && <EmptyNote>{chosenDay ? 'You have no shoot on this day.' : 'You have no shoots in this month.'}</EmptyNote>}
            {shown.map(shoot => <ShootCard key={shoot.eventId} shoot={shoot} today={today} />)}
          </>
        );
      }}
    </LivePage>
  );
}

interface MonthGridProps {
  month: string;
  shoots: Shoot[];
  today: string;
  chosenDay: string | null;
  onChoose: (day: string) => void;
}

function MonthGrid({ month, shoots, today, chosenDay, onChoose }: MonthGridProps) {
  const { colors, typography, radii } = useTheme();
  return (
    <View style={[styles.grid, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.xl }]}>
      <View style={styles.week}>
        {WEEKDAYS.map(name => <Text key={name} style={[typography.footnote, styles.weekday, { color: colors.textSecondary }]}>{name}</Text>)}
      </View>
      <View style={styles.week}>
        {monthGrid(month).map((day, index) => {
          if (!day) return <View key={`blank-${index}`} style={styles.cell} />;
          const states = shoots.filter(({ eventDate }) => shootDay(eventDate) === day).map(shoot => shootState(shoot, today));
          const kind = DAY_KINDS.find(dayKind => dayKind.states.some(state => states.includes(state)));
          const shootCount = states.length === 1 ? '1 shoot' : `${states.length} shoots`;
          return (
            <View key={day} style={styles.cell}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: day === chosenDay }}
                accessibilityLabel={`${dayLabel(day)}${day === today ? ', today' : ''}, ${kind ? `${shootCount}, ${kind.label}` : 'no shoot'}`}
                onPress={() => onChoose(day)}
                style={[styles.day, { borderRadius: radii.md, backgroundColor: kind?.color ?? colors.surface },
                  day === today && { borderColor: colors.textSecondary }, day === chosenDay && { borderColor: colors.textPrimary, borderWidth: 3 }]}
              >
                <Text style={[typography.headline, { color: kind ? '#FFFFFF' : colors.textPrimary }]}>{dayNumber(day)}</Text>
              </Pressable>
            </View>
          );
        })}
      </View>
      <View style={styles.legend}>
        {DAY_KINDS.map(({ label, color }) => (
          <View key={label} style={styles.legendItem}>
            <View style={[styles.legendColor, { backgroundColor: color }]} />
            <Text style={[typography.footnote, { color: colors.textSecondary }]}>{label}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

// Not 100 / 7: on the iPhone seven of those come to just over the full width and Sunday wraps (seen 2026-12-28, iOS 26.5).
const DAY_WIDTH = '14.28%';

const styles = StyleSheet.create({
  grid: { borderWidth: 1, padding: 10 },
  week: { flexDirection: 'row', flexWrap: 'wrap' },
  weekday: { width: DAY_WIDTH, textAlign: 'center', paddingVertical: 6 },
  cell: { width: DAY_WIDTH, padding: 2 },
  day: { height: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'transparent' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 6, justifyContent: 'center', paddingTop: 10 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendColor: { width: 12, height: 12, borderRadius: 4 },
});
