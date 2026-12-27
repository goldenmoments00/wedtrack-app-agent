import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useLiveRead } from '@/hooks/use-live-read';
import { useTheme } from '@/hooks/use-theme';
import { agentWork } from '@/services/live-auth-runtime';
import type { PaySummary } from '@/services/agent-work';
import { dayLabel, formatPaise, indianDay, monthOf, shootDay } from '@/services/studio-calendar';
import { EmptyNote, LivePage, PageTitle, SectionTitle } from './live-page';
import { MonthBar } from './month-bar';
import { openShoot, payText, ROLE_NAMES } from './shoot-card';

const METHOD_NAMES: Record<string, string> = {
  CASH: 'Cash', CARD: 'Card', UPI: 'UPI', BANK_TRANSFER: 'Bank transfer', CHEQUE: 'Cheque',
};

function balanceLine({ balancePaise }: PaySummary) {
  if (balancePaise > 0) return { label: 'Still to be paid', amount: formatPaise(balancePaise) };
  if (balancePaise < 0) return { label: 'Paid ahead', amount: formatPaise(-balancePaise) };
  return { label: 'Still to be paid', amount: formatPaise(0) };
}

export function AgentPay() {
  const { colors, typography } = useTheme();
  const [month, setMonth] = useState(() => monthOf(indianDay(new Date())));
  const readPay = useCallback(() => agentWork.monthPay(month), [month]);
  const live = useLiveRead(readPay, month);

  const header = (
    <>
      <Pressable accessibilityRole="button" style={styles.back} onPress={() => router.navigate('/(tabs)')}>
        <Ionicons name="chevron-back" size={18} color={colors.textPrimary} />
        <Text style={[typography.headline, { color: colors.textPrimary }]}>Home</Text>
      </Pressable>
      <PageTitle title="My pay" message="A shoot counts in the month of its booking date, once the studio marks your work completed." />
      <MonthBar month={month} onChange={setMonth} />
    </>
  );
  return (
    <LivePage live={live} place="tab" header={header}>
      {({ summary, earned, payments }) => {
        const balance = balanceLine(summary);
        return (
          <>
            <Rows>
              <Row title="Earned" amount={formatPaise(summary.earnedPaise)} />
              <Row title="Paid to you" amount={formatPaise(summary.paidPaise)} />
              <Row title={balance.label} amount={balance.amount} />
            </Rows>
            <SectionTitle title="What you earned" />
            {earned.length === 0 && <EmptyNote>Nothing earned in this month yet.</EmptyNote>}
            {earned.length > 0 && (
              <Rows>
                {earned.map(item => (
                  <Row key={`${item.eventId}-${item.role}`} title={item.eventName} amount={payText(item.amountPaise)}
                    detail={`#${item.orderNumber} · ${ROLE_NAMES[item.role]} · ${dayLabel(shootDay(item.eventDate))}`}
                    onPress={() => openShoot(item.eventId)} />
                ))}
              </Rows>
            )}
            <SectionTitle title="What you were paid" />
            {payments.length === 0 && <EmptyNote>No payment recorded in this month yet.</EmptyNote>}
            {payments.length > 0 && (
              <Rows>
                {payments.map(({ id, method, paidAt, amountPaise }) => (
                  <Row key={id} title={METHOD_NAMES[method] ?? 'Other'} detail={dayLabel(indianDay(new Date(paidAt)))} amount={formatPaise(amountPaise)} />
                ))}
              </Rows>
            )}
          </>
        );
      }}
    </LivePage>
  );
}

function Rows({ children }: { children: React.ReactNode }) {
  const { colors, radii } = useTheme();
  return <View style={[styles.rows, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg }]}>{children}</View>;
}

function Row({ title, detail, amount, onPress }: { title: string; detail?: string; amount: string; onPress?: () => void }) {
  const { colors, typography } = useTheme();
  const content = (
    <>
      <View style={styles.rowText}>
        <Text style={[typography.headline, { color: colors.textPrimary }]}>{title}</Text>
        {detail && <Text style={[typography.subhead, { color: colors.textSecondary }]}>{detail}</Text>}
      </View>
      <Text style={[typography.title3, { color: colors.textPrimary }]}>{amount}</Text>
      {onPress && <Ionicons name="chevron-forward" size={16} color={colors.textSecondary} />}
    </>
  );
  if (!onPress) return <View style={styles.row}>{content}</View>;
  return <Pressable accessibilityRole="button" accessibilityHint="Opens the shoot" onPress={onPress} style={styles.row}>{content}</Pressable>;
}

const styles = StyleSheet.create({
  back: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, alignSelf: 'flex-start' },
  rows: { borderWidth: 1, paddingHorizontal: 14, paddingVertical: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingVertical: 8 },
  rowText: { flex: 1, gap: 2 },
});
