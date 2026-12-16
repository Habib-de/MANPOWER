import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, Animated, Easing, Pressable, Platform, TouchableOpacity } from 'react-native';
import Svg, { Circle, G } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';

const NATIVE = Platform.OS !== 'web';

const getTheme = (dark: boolean) => ({
  card: dark ? '#1E1E1E' : '#FFFFFF',
  text: dark ? '#FFFFFF' : '#263238',
  sub: dark ? '#B0B0B0' : '#78909C',
  line: dark ? '#333333' : '#ECEFF1',
  track: dark ? '#2C2C2C' : '#ECEFF1',
  chip: dark ? '#262626' : '#F1F8F2',
});
type Theme = ReturnType<typeof getTheme>;

const compactNum = (n: number) =>
  n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1_000 ? `${(n / 1_000).toFixed(1)}K` : `${n}`;

const isCompleted = (st: string) => ['COMPLETED', 'SUCCESS'].includes((st || '').toUpperCase());
const isPending = (st: string) => (st || '').toUpperCase().includes('PENDING');

/* ---------- Animation helpers ---------- */

function FadeIn({ delay = 0, children, style }: { delay?: number; children: React.ReactNode; style?: any }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, {
      toValue: 1,
      duration: 600,
      delay,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: NATIVE,
    }).start();
  }, []);
  return (
    <Animated.View
      style={[
        style,
        { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }] },
      ]}
    >
      {children}
    </Animated.View>
  );
}

function AnimatedNumber({ value, prefix = '', style }: { value: number; prefix?: string; style?: any }) {
  const [display, setDisplay] = useState(0);
  useEffect(() => {
    const v = new Animated.Value(0);
    const id = v.addListener(({ value: x }) => setDisplay(Math.round(x)));
    Animated.timing(v, {
      toValue: value,
      duration: 1100,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
    return () => v.removeListener(id);
  }, [value]);
  return (
    <Text style={style} numberOfLines={1}>
      {prefix}
      {display.toLocaleString()}
    </Text>
  );
}

/* ---------- Charts ---------- */

function BarChart({ data, theme, color }: { data: { label: string; value: number }[]; theme: Theme; color: string }) {
  const progress = useRef(new Animated.Value(0)).current;
  const key = data.map((d) => d.value).join(',');

  useEffect(() => {
    progress.setValue(0);
    Animated.timing(progress, {
      toValue: 1,
      duration: 900,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [key]);

  const max = Math.max(...data.map((d) => d.value), 1);
  const H = 170;

  if (data.every((d) => d.value === 0)) {
    return <Text style={{ color: theme.sub, textAlign: 'center', paddingVertical: 60 }}>No contributions yet</Text>;
  }

  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 14, height: H + 44 }}>
      {data.map((d, i) => {
        const h = progress.interpolate({ inputRange: [0, 1], outputRange: [0, (d.value / max) * H] });
        const isLast = i === data.length - 1;
        return (
          <View key={d.label + i} style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end' }}>
            <Text style={{ fontSize: 11, color: theme.sub, marginBottom: 4 }}>{d.value > 0 ? compactNum(d.value) : ''}</Text>
            <Animated.View
              style={{
                width: '60%',
                maxWidth: 48,
                height: h,
                borderRadius: 8,
                backgroundColor: isLast ? color : color + '88',
              }}
            />
            <Text style={{ fontSize: 11, color: theme.sub, marginTop: 6 }}>{d.label}</Text>
          </View>
        );
      })}
    </View>
  );
}

type Segment = { label: string; value: number; color: string };

function Donut({
  segments,
  theme,
  centerValue,
  centerLabel,
  size = 150,
  stroke = 22,
}: {
  segments: Segment[];
  theme: Theme;
  centerValue: string;
  centerLabel: string;
  size?: number;
  stroke?: number;
}) {
  const [p, setP] = useState(0);
  const key = segments.map((s) => s.value).join(',');

  useEffect(() => {
    const v = new Animated.Value(0);
    const id = v.addListener(({ value }) => setP(value));
    Animated.timing(v, {
      toValue: 1,
      duration: 1000,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
    return () => v.removeListener(id);
  }, [key]);

  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const total = segments.reduce((s, x) => s + x.value, 0);
  let offset = 0;

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18, flexWrap: 'wrap' }}>
      <View style={{ width: size, height: size }}>
        <Svg width={size} height={size}>
          <G rotation="-90" origin={`${size / 2}, ${size / 2}`}>
            <Circle cx={size / 2} cy={size / 2} r={r} stroke={theme.track} strokeWidth={stroke} fill="none" />
            {total > 0 &&
              segments.map((s) => {
                const len = (s.value / total) * c * p;
                const el = (
                  <Circle
                    key={s.label}
                    cx={size / 2}
                    cy={size / 2}
                    r={r}
                    stroke={s.color}
                    strokeWidth={stroke}
                    fill="none"
                    strokeDasharray={`${len} ${c - len}`}
                    strokeDashoffset={-offset}
                  />
                );
                offset += len;
                return el;
              })}
          </G>
        </Svg>
        <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
          <Text style={{ fontSize: 20, fontWeight: 'bold', color: theme.text }}>{centerValue}</Text>
          <Text style={{ fontSize: 11, color: theme.sub }}>{centerLabel}</Text>
        </View>
      </View>

      <View style={{ gap: 10, flex: 1, minWidth: 120 }}>
        {segments.map((sg) => (
          <View key={sg.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: sg.color }} />
            <View>
              <Text style={{ fontSize: 12, color: theme.sub }}>{sg.label}</Text>
              <Text style={{ fontSize: 14, fontWeight: '600', color: theme.text }}>
                {sg.value}
                {total > 0 ? `  ·  ${Math.round((sg.value / total) * 100)}%` : ''}
              </Text>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

/* ---------- Main desktop dashboard ---------- */

type Props = {
  isDarkMode: boolean;
  greeting: string;
  name: string;
  role: string;
  totalContributed: number;
  contributionsCount: number;
  upcomingMeetingsCount: number;
  volunteerTotal: number;
  contributions: { amount: number; transactionDate: string; status: string; paymentMethod?: string }[];
  activities: { title: string; description: string; date: string; amount?: number; icon: string; color: string }[];
  upcomingMeeting: { date: string; title: string } | null;
  notification: { message: string; unread: boolean } | null;
  quickActions: { name: string; icon: string; route: string; color: string }[];
  onNavigate: (route: string) => void;
};

const PALETTE = ['#4CAF50', '#2196F3', '#FF9800', '#9C27B0', '#B0BEC5'];

export default function MemberDashboardCharts(props: Props) {
  const t = getTheme(props.isDarkMode);

  const kpis = [
    { label: 'Total contributed', value: props.totalContributed, prefix: 'KES ', icon: 'cash', color: '#4CAF50', route: '/(member)/mycontributions' },
    { label: 'Contributions made', value: props.contributionsCount, prefix: '', icon: 'stats-chart', color: '#2196F3', route: '/(member)/mycontributions' },
    { label: 'Upcoming meetings', value: props.upcomingMeetingsCount, prefix: '', icon: 'calendar', color: '#9C27B0', route: '/(member)/meetings' },
    { label: 'Group volunteer', value: props.volunteerTotal, prefix: 'KES ', icon: 'heart', color: '#FF9800', route: '/(member)/volunteercontributions' },
  ];

  // Status donut
  const completedN = props.contributions.filter((c) => isCompleted(c.status)).length;
  const pendingN = props.contributions.filter((c) => isPending(c.status)).length;
  const otherN = Math.max(props.contributions.length - completedN - pendingN, 0);
  const statusSegments: Segment[] = [
    { label: 'Completed', value: completedN, color: '#4CAF50' },
    { label: 'Pending', value: pendingN, color: '#FFC107' },
    { label: 'Other', value: otherN, color: '#B0BEC5' },
  ].filter((x) => x.value > 0 || x.label === 'Completed');
  const completedPct = props.contributions.length > 0 ? Math.round((completedN / props.contributions.length) * 100) : 0;

  // Payment method donut (completed only, top 4)
  const methodMap: Record<string, number> = {};
  props.contributions
    .filter((c) => isCompleted(c.status))
    .forEach((c) => {
      const m = (c.paymentMethod || 'Other').toString();
      methodMap[m] = (methodMap[m] || 0) + 1;
    });
  const methodSegments: Segment[] = Object.entries(methodMap)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([label, value], i) => ({ label, value, color: PALETTE[i % PALETTE.length] }));

  // Monthly bars (completed, last 6 months)
  const monthlyMap: Record<string, number> = {};
  props.contributions
    .filter((c) => isCompleted(c.status))
    .forEach((c) => {
      const d = new Date(c.transactionDate);
      if (isNaN(d.getTime())) return;
      const k = `${d.getFullYear()}-${d.getMonth()}`;
      monthlyMap[k] = (monthlyMap[k] || 0) + c.amount;
    });
  const now = new Date();
  const monthly = Array.from({ length: 6 }, (_, idx) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (5 - idx), 1);
    return {
      label: d.toLocaleDateString('en-US', { month: 'short' }),
      value: monthlyMap[`${d.getFullYear()}-${d.getMonth()}`] || 0,
    };
  });

  return (
    <View style={{ width: '100%', maxWidth: 1400, alignSelf: 'center', gap: 16 }}>
      {/* Welcome */}
      <FadeIn delay={0}>
        <Text style={[s.welcome, { color: t.text }]}>
          {props.greeting}, {props.name}!
        </Text>
        <Text style={{ color: t.sub, marginTop: 4 }}>
          {new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
        </Text>
        <View style={s.chipRow}>
          <View style={[s.miniChip, { backgroundColor: t.chip }]}>
            <Text style={{ color: t.sub, fontSize: 12, fontWeight: '600' }}>Role: {props.role}</Text>
          </View>
        </View>
      </FadeIn>

      {/* KPI strip */}
      <FadeIn delay={100}>
        <View style={[s.card, { backgroundColor: t.card, flexDirection: 'row', padding: 0, flexWrap: 'wrap' }]}>
          {kpis.map((k, i) => (
            <Pressable
              key={k.label}
              onPress={() => props.onNavigate(k.route)}
              style={(st: any) => [
                s.kpi,
                { borderRightColor: t.line, borderRightWidth: i < kpis.length - 1 ? 1 : 0 },
                st.hovered && { backgroundColor: t.chip },
              ]}
            >
              <View style={[s.kpiIcon, { backgroundColor: k.color + '22' }]}>
                <Ionicons name={k.icon as any} size={22} color={k.color} />
              </View>
              <View style={{ flex: 1 }}>
                <AnimatedNumber value={k.value} prefix={k.prefix} style={[s.kpiValue, { color: t.text }]} />
                <Text style={{ color: t.sub, fontSize: 12 }}>{k.label}</Text>
              </View>
            </Pressable>
          ))}
        </View>
      </FadeIn>

      {/* Charts row */}
      <View style={s.row}>
        <FadeIn delay={200} style={{ flex: 1, minWidth: 300 }}>
          <View style={[s.card, { backgroundColor: t.card }]}>
            <Text style={[s.cardTitle, { color: t.text }]}>Contribution status</Text>
            <Text style={{ color: t.sub, fontSize: 12, marginBottom: 14 }}>Completed vs pending</Text>
            <Donut segments={statusSegments} theme={t} centerValue={`${completedPct}%`} centerLabel="completed" />
          </View>
        </FadeIn>

        <FadeIn delay={300} style={{ flex: 1, minWidth: 300 }}>
          <View style={[s.card, { backgroundColor: t.card }]}>
            <Text style={[s.cardTitle, { color: t.text }]}>Payment methods</Text>
            <Text style={{ color: t.sub, fontSize: 12, marginBottom: 14 }}>How you usually pay</Text>
            {methodSegments.length === 0 ? (
              <Text style={{ color: t.sub, paddingVertical: 50, textAlign: 'center' }}>No payments yet</Text>
            ) : (
              <Donut segments={methodSegments} theme={t} centerValue={`${completedN}`} centerLabel="payments" />
            )}
          </View>
        </FadeIn>

        <FadeIn delay={400} style={{ flex: 2, minWidth: 380 }}>
          <View style={[s.card, { backgroundColor: t.card }]}>
            <Text style={[s.cardTitle, { color: t.text }]}>Monthly contributions</Text>
            <Text style={{ color: t.sub, fontSize: 12, marginBottom: 14 }}>Completed, last 6 months (KES)</Text>
            <BarChart data={monthly} theme={t} color="#4CAF50" />
          </View>
        </FadeIn>
      </View>

      {/* Quick actions */}
      <FadeIn delay={500}>
        <View style={[s.card, { backgroundColor: t.card }]}>
          <Text style={[s.cardTitle, { color: t.text, marginBottom: 12 }]}>Quick actions</Text>
          <View style={s.chipRow}>
            {props.quickActions.map((a) => (
              <Pressable
                key={a.name}
                onPress={() => props.onNavigate(a.route)}
                style={(st: any) => [
                  s.actionChip,
                  { backgroundColor: t.chip, borderColor: t.line },
                  Platform.OS === 'web' && ({ transitionProperty: 'transform, background-color', transitionDuration: '150ms' } as any),
                  st.hovered && { backgroundColor: a.color + '22', borderColor: a.color, transform: [{ translateY: -2 }] },
                ]}
              >
                <Ionicons name={a.icon as any} size={16} color={a.color} />
                <Text style={{ color: t.text, fontSize: 13, fontWeight: '500' }}>{a.name}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      </FadeIn>

      {/* Lists */}
      <View style={s.row}>
        <FadeIn delay={600} style={{ flex: 1, minWidth: 320 }}>
          <View style={[s.card, { backgroundColor: t.card }]}>
            <View style={s.headRow}>
              <Text style={[s.cardTitle, { color: t.text }]}>Recent activities</Text>
              <TouchableOpacity onPress={() => props.onNavigate('/(member)/mycontributions')}>
                <Text style={{ color: '#2196F3', fontSize: 13, fontWeight: '600' }}>View all</Text>
              </TouchableOpacity>
            </View>
            {props.activities.length === 0 && <Text style={{ color: t.sub }}>No recent activities</Text>}
            {props.activities.map((a, i) => (
              <View key={i} style={[s.listRow, { borderBottomColor: t.line }]}>
                <View style={[s.dot, { backgroundColor: a.color + '22' }]}>
                  <Text style={{ fontSize: 16 }}>{a.icon}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: t.text, fontWeight: '600', fontSize: 14 }}>{a.title}</Text>
                  <Text style={{ color: t.sub, fontSize: 12 }}>{a.description}</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={{ color: t.sub, fontSize: 11 }}>{a.date}</Text>
                  {a.amount ? (
                    <Text style={{ color: '#4CAF50', fontWeight: 'bold', fontSize: 13 }}>KES {a.amount.toLocaleString()}</Text>
                  ) : null}
                </View>
              </View>
            ))}
          </View>
        </FadeIn>

        <FadeIn delay={700} style={{ flex: 1, minWidth: 320 }}>
          <View style={[s.card, { backgroundColor: t.card }]}>
            <Text style={[s.cardTitle, { color: t.text, marginBottom: 6 }]}>Upcoming & notifications</Text>
            {!props.upcomingMeeting && !props.notification && <Text style={{ color: t.sub }}>Nothing new 🎉</Text>}

            {props.upcomingMeeting && (
              <View style={[s.listRow, { borderBottomColor: t.line }]}>
                <View style={[s.dot, { backgroundColor: '#9C27B022' }]}>
                  <Ionicons name="calendar" size={18} color="#9C27B0" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: t.text, fontWeight: '600', fontSize: 14 }}>{props.upcomingMeeting.title}</Text>
                  <Text style={{ color: t.sub, fontSize: 12 }}>{props.upcomingMeeting.date}</Text>
                </View>
              </View>
            )}

            {props.notification && (
              <View style={[s.listRow, { borderBottomColor: t.line }]}>
                <View style={[s.dot, { backgroundColor: (props.notification.unread ? '#F44336' : '#FF9800') + '22' }]}>
                  <Ionicons name="notifications" size={18} color={props.notification.unread ? '#F44336' : '#FF9800'} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text
                    style={{
                      color: props.notification.unread ? '#F44336' : t.text,
                      fontWeight: props.notification.unread ? 'bold' : '600',
                      fontSize: 14,
                    }}
                    numberOfLines={2}
                  >
                    {props.notification.message}
                  </Text>
                  <Text style={{ color: t.sub, fontSize: 12 }}>{props.notification.unread ? 'Unread' : 'Read'}</Text>
                </View>
              </View>
            )}
          </View>
        </FadeIn>
      </View>

      <FadeIn delay={800}>
        <Text style={{ textAlign: 'center', color: t.sub, fontSize: 12, marginTop: 8 }}>
          Powered by MANSOFT · Infinite Possibilities
        </Text>
      </FadeIn>
    </View>
  );
}

const s = StyleSheet.create({
  welcome: { fontSize: 24, fontWeight: 'bold' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  card: {
    borderRadius: 14,
    padding: 18,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.07,
    shadowRadius: 6,
  },
  cardTitle: { fontSize: 16, fontWeight: 'bold' },
  headRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  kpi: { flex: 1, minWidth: 200, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 18 },
  kpiIcon: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  kpiValue: { fontSize: 20, fontWeight: 'bold' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  miniChip: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  actionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  dot: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
});