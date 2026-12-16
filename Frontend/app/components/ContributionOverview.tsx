import React, { useState } from 'react';
import { Modal, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

const money = (n: number) => `KES ${n.toLocaleString()}`;

interface Item {
  amount: number;
  status: string;
  transactionDate: string;
  paymentDate?: string;
}

interface Props {
  contributions: Item[];
  totalContributed: number;
  totalPending: number;
  pendingCount: number;
  penalties: number;
  expectedAmount: number;
  nextDueDate: string;
  reminder: string;
  onPay: () => void;
  onLoans: () => void;
}

export default function ContributionOverview(p: Props) {
  const [showChart, setShowChart] = useState(false);
  const { width } = useWindowDimensions();
  const isDesktop = width >= 768;
  const now = new Date();
  const paid = p.contributions.filter((c) => c.status === 'Completed');

  // Last six months, oldest first
  const months = [5, 4, 3, 2, 1, 0].map((back) => {
    const month = new Date(now.getFullYear(), now.getMonth() - back, 1);
    const total = paid
      .filter((c) => {
        const d = new Date(c.paymentDate || c.transactionDate);
        return d.getFullYear() === month.getFullYear() && d.getMonth() === month.getMonth();
      })
      .reduce((sum, c) => sum + c.amount, 0);
    return { label: month.toLocaleDateString('en-US', { month: 'short' }), total };
  });
  const highest = Math.max(...months.map((m) => m.total), 1);

  const last = [...paid].sort((a, b) => new Date(b.transactionDate).getTime() - new Date(a.transactionDate).getTime())[0];
  const lastDate = last
    ? new Date(last.transactionDate).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' })
    : 'Never';
  // The pending notice is already on the top line, so don't repeat it
  const reminder = p.reminder.startsWith('You have ') && p.pendingCount > 0 ? '' : p.reminder;
  const owes = p.pendingCount > 0;

  return (
    <View style={styles.wrap}>
      {(() => {
        const due = owes && (
          <View style={styles.part}>
            <View style={styles.flex}>
              <Text style={styles.big}>{money(p.totalPending)} due now</Text>
              <Text style={styles.warn}>{p.pendingCount} pending contribution(s), please pay soon</Text>
            </View>
            <TouchableOpacity style={styles.small} onPress={p.onPay}>
              <Text style={styles.buttonText}>Pay now</Text>
            </TouchableOpacity>
          </View>
        );
        const next = (
          <View style={styles.part}>
            <View style={styles.flex}>
              <Text style={styles.big}>{money(p.expectedAmount)} next</Text>
              <Text style={styles.label}>{p.nextDueDate || 'No due date set'}</Text>
            </View>
            {!owes && (
              <TouchableOpacity style={styles.small} onPress={p.onPay}>
                <Text style={styles.buttonText}>Contribute</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity style={[styles.small, styles.secondary]} onPress={p.onLoans}>
              <Text style={styles.secondaryText}>Loans</Text>
            </TouchableOpacity>
          </View>
        );
        const strip = (children: React.ReactNode) => (
          <LinearGradient colors={['#FFE7D1', '#DCEBFF']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.strip}>
            {children}
          </LinearGradient>
        );

        // Desktop: one strip split by a line. Phone: a strip each.
        return isDesktop ? (
          strip(
            <View style={styles.across}>
              {due && <View style={styles.flex}>{due}</View>}
              {owes && <View style={styles.divider} />}
              <View style={styles.flex}>{next}</View>
            </View>
          )
        ) : (
          <>
            {due && strip(due)}
            {strip(next)}
          </>
        );
      })()}

      <View style={styles.card}>
        <View style={styles.stats}>
          {[
            { label: 'Last paid', value: lastDate, sub: last ? money(last.amount) : '' },
            { label: 'Total paid', value: money(p.totalContributed), sub: '' },
            { label: 'Pending', value: money(p.totalPending), sub: '' },
          ].map((item) => (
            <View key={item.label} style={styles.stat}>
              <Text style={styles.label}>{item.label}</Text>
              <Text style={styles.value}>{item.value}</Text>
              {!!item.sub && <Text style={styles.label}>{item.sub}</Text>}
            </View>
          ))}
        </View>

        {!!reminder && <Text style={styles.notice}>{reminder}</Text>}
        {p.penalties > 0 && <Text style={styles.notice}>Late penalties so far: {money(p.penalties)}</Text>}
      </View>

      <TouchableOpacity style={styles.toggle} onPress={() => setShowChart(!showChart)}>
        <Text style={styles.secondaryText}>{showChart ? 'Hide chart' : 'Show 6-month chart'}</Text>
      </TouchableOpacity>

      {showChart && (
        <View style={styles.chartBox}>
          <View style={styles.chart}>
            {months.map((m) => (
              <View key={m.label} style={styles.column}>
                <Text style={styles.barValue}>{m.total > 0 ? m.total.toLocaleString() : ''}</Text>
                <View style={[styles.bar, { height: Math.max((m.total / highest) * 50, 2) }]} />
                <Text style={styles.barValue}>{m.label}</Text>
              </View>
            ))}
          </View>
        </View>
      )}
    </View>
  );
}

export function AppPopup({ popup, onClose }: { popup: { title: string; message: string } | null; onClose: () => void }) {
  return (
    <Modal visible={!!popup} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.popup}>
          <Text style={styles.title}>{popup?.title}</Text>
          <Text style={styles.message}>{popup?.message}</Text>
          <TouchableOpacity style={styles.button} onPress={onClose}>
            <Text style={styles.buttonText}>OK</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: 10 },
  flex: { flex: 1 },
  card: { backgroundColor: '#FFF', borderRadius: 12, overflow: 'hidden' },
  strip: { borderRadius: 12, paddingVertical: 10, paddingHorizontal: 12, marginBottom: 8 },
  across: { flexDirection: 'row', alignItems: 'center' },
  part: { flexGrow: 1, flexBasis: 'auto', flexDirection: 'row', alignItems: 'center', gap: 8 },
  divider: { width: 1, alignSelf: 'stretch', backgroundColor: '#9AA5BF', marginHorizontal: 16 },
  big: { fontSize: 18, fontWeight: 'bold', color: '#1F2A44' },
  warn: { fontSize: 12, fontWeight: '600', color: '#B45309' },
  label: { fontSize: 11, color: '#5B6785' },
  small: { backgroundColor: '#1F4E9C', paddingVertical: 8, paddingHorizontal: 12, borderRadius: 8 },
  buttonText: { color: '#FFF', fontWeight: 'bold', fontSize: 12 },
  secondary: { backgroundColor: '#FFF' },
  secondaryText: { color: '#1F4E9C', fontWeight: 'bold', fontSize: 12 },
  stats: { flexDirection: 'row', paddingVertical: 8 },
  stat: { flex: 1, alignItems: 'center' },
  value: { fontSize: 14, fontWeight: 'bold', color: '#1F2A44' },
  notice: { fontSize: 12, color: '#B45309', paddingHorizontal: 12, paddingBottom: 8 },
  toggle: { alignSelf: 'flex-end', paddingVertical: 6, paddingHorizontal: 4 },
  chartBox: { backgroundColor: '#FFF', borderRadius: 12, padding: 8 },
  chart: { flexDirection: 'row', alignItems: 'flex-end', height: 84 },
  column: { flex: 1, alignItems: 'center', justifyContent: 'flex-end' },
  barValue: { fontSize: 10, color: '#5B6785' },
  bar: { width: 18, borderRadius: 4, backgroundColor: '#F2A25C', marginVertical: 2 },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  popup: { width: '100%', maxWidth: 360, backgroundColor: '#FFF', borderRadius: 16, padding: 20 },
  title: { fontSize: 15, fontWeight: 'bold', color: '#1F2A44', marginBottom: 10 },
  message: { color: '#333', marginBottom: 16 },
  button: { backgroundColor: '#1F4E9C', paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
});