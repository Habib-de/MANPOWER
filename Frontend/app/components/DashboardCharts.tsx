import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, Animated, Easing, Pressable, Platform } from 'react-native';
import Svg, { Circle, G } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';

const NATIVE = Platform.OS !== 'web';

const getTheme = (dark: boolean) => ({
  card: dark ? '#1E1E1E' : '#FFFFFF',
  text: dark ? '#FFFFFF' : '#263238',
  sub: dark ? '#B0B0B0' : '#78909C',
  line: dark ? '#333333' : '#ECEFF1',
  track: dark ? '#2C2C2C' : '#ECEFF1',
  chip: dark ? '#262626' : '#F5F9FF',
});
type Theme = ReturnType<typeof getTheme>;

const compact = (n: number) =>
  n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1_000 ? `${(n / 1_000).toFixed(1)}K` : `${n}`;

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
        {
          opacity: v,
          transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }],
        },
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
    return <Text style={{ color: theme.sub, textAlign: 'center', paddingVertical: 60 }}>No collections yet</Text>;
  }

  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 14, height: H + 44 }}>
      {data.map((d, i) => {
        const h = progress.interpolate({ inputRange: [0, 1], outputRange: [0, (d.value / max) * H] });
        const isLast = i === data.length - 1;
        return (
          <View key={d.label + i} style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end' }}>
            <Text style={{ fontSize: 11, color: theme.sub, marginBottom: 4 }}>{d.value > 0 ? compact(d.value) : ''}</Text>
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
  format = (n: number) => n.toLocaleString(),
  size = 150,
  stroke = 22,
}: {
  segments: Segment[];
  theme: Theme;
  centerValue: string;
  centerLabel: string;
  format?: (n: number) => string;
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
        {segments.map((s) => (
          <View key={s.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: s.color }} />
            <View>
              <Text style={{ fontSize: 12, color: theme.sub }}>{s.label}</Text>
              <Text style={{ fontSize: 14, fontWeight: '600', color: theme.text }}>
                {format(s.value)}
                {total > 0 ? `  ·  ${Math.round((s.value / total) * 100)}%` : ''}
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
  adminName: string;
  totalContributions: number;
  pendingTotal: number;
  overdueCount: number;
  totalMembers: number;
  inactiveMembers: number;
  totalGroups: number;
  activeGroups: number;
  investments: number;
  monthly: { label: string; value: number }[];
  recent: { name: string; group: string; amount: number; date: string }[];
  pending: { name: string; due: string; amount: number; hasPenalty: boolean }[];
  groups: { name: string; members: number; active: boolean }[];
  quickActions: { name: string; icon: string; route: string; color: string }[];
  onNavigate: (route: string) => void;
};

export default function DashboardCharts(props: Props) {
  const t = getTheme(props.isDarkMode);
  const kes = (n: number) => `KES ${n.toLocaleString()}`;

  const kpis = [
    { label: 'Total collected', value: props.totalContributions, prefix: 'KES ', icon: 'cash', color: '#4CAF50', route: '/(groupadmin)/group-contributions' },
    { label: 'Pending', value: props.pendingTotal, prefix: 'KES ', icon: 'hourglass', color: '#FFC107', route: '/(groupadmin)/record-contributions' },
    { label: 'Overdue', value: props.overdueCount, prefix: '', icon: 'alert-circle', color: '#F44336', route: '/(groupadmin)/record-contributions' },
    { label: 'Members', value: props.totalMembers, prefix: '', icon: 'people', color: '#FF9800', route: '/(groupadmin)/group-members' },
  ];

  const moneySegments: Segment[] = [
    { label: 'Collected', value: props.totalContributions, color: '#4CAF50' },
    { label: 'Pending', value: props.pendingTotal, color: '#FFC107' },
  ];
  const memberSegments: Segment[] = [
    { label: 'Active', value: Math.max(props.totalMembers - props.inactiveMembers, 0), color: '#2196F3' },
    { label: 'Inactive', value: props.inactiveMembers, color: '#B0BEC5' },
  ];

  const moneyTotal = props.totalContributions + props.pendingTotal;
  const collectedPct = moneyTotal > 0 ? Math.round((props.totalContributions / moneyTotal) * 100) : 0;

  return (
    <View style={{ width: '100%', maxWidth: 1400, alignSelf: 'center', gap: 16 }}>
      {/* Welcome */}
      <FadeIn delay={0}>
        <Text style={[s.welcome, { color: t.text }]}>Welcome back, {props.adminName}!</Text>
        <Text style={{ color: t.sub, marginTop: 4 }}>
          {new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
        </Text>
        <View style={s.chipRow}>
          {[
            `${props.totalGroups} groups`,
            `${props.activeGroups} active`,
            `${props.investments} investments`,
          ].map((txt) => (
            <View key={txt} style={[s.miniChip, { backgroundColor: t.chip }]}>
              <Text style={{ color: t.sub, fontSize: 12, fontWeight: '600' }}>{txt}</Text>
            </View>
          ))}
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

      {/* Charts row: Members | Collected vs pending | Monthly collections */}
      <View style={s.row}>
        <FadeIn delay={200} style={{ flex: 1, minWidth: 300 }}>
          <View style={[s.card, { backgroundColor: t.card }]}>
            <Text style={[s.cardTitle, { color: t.text }]}>Members</Text>
            <Text style={{ color: t.sub, fontSize: 12, marginBottom: 14 }}>Active vs inactive</Text>
            <Donut segments={memberSegments} theme={t} centerValue={`${props.totalMembers}`} centerLabel="members" />
          </View>
        </FadeIn>

        <FadeIn delay={300} style={{ flex: 1, minWidth: 300 }}>
          <View style={[s.card, { backgroundColor: t.card }]}>
            <Text style={[s.cardTitle, { color: t.text }]}>Collected vs pending</Text>
            <Text style={{ color: t.sub, fontSize: 12, marginBottom: 14 }}>Share of money received</Text>
            <Donut segments={moneySegments} theme={t} centerValue={`${collectedPct}%`} centerLabel="collected" format={kes} />
          </View>
        </FadeIn>

        <FadeIn delay={400} style={{ flex: 2, minWidth: 380 }}>
          <View style={[s.card, { backgroundColor: t.card }]}>
            <Text style={[s.cardTitle, { color: t.text }]}>Monthly collections</Text>
            <Text style={{ color: t.sub, fontSize: 12, marginBottom: 14 }}>Completed contributions, last 6 months (KES)</Text>
            <BarChart data={props.monthly} theme={t} color="#2196F3" />
          </View>
        </FadeIn>
      </View>

      {/* Quick actions as slim chips */}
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
        <FadeIn delay={600} style={{ flex: 1, minWidth: 300 }}>
          <View style={[s.card, { backgroundColor: t.card }]}>
            <Text style={[s.cardTitle, { color: t.text, marginBottom: 8 }]}>Recent contributions</Text>
            {props.recent.length === 0 && <Text style={{ color: t.sub }}>Nothing yet</Text>}
            {props.recent.map((r, i) => (
              <View key={i} style={[s.listRow, { borderBottomColor: t.line }]}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: t.text, fontWeight: '600', fontSize: 14 }}>{r.name}</Text>
                  <Text style={{ color: t.sub, fontSize: 12 }}>{r.group}</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={{ color: '#4CAF50', fontWeight: 'bold', fontSize: 14 }}>{kes(r.amount)}</Text>
                  <Text style={{ color: t.sub, fontSize: 11 }}>{r.date}</Text>
                </View>
              </View>
            ))}
          </View>
        </FadeIn>

        <FadeIn delay={700} style={{ flex: 1, minWidth: 300 }}>
          <View style={[s.card, { backgroundColor: t.card }]}>
            <Text style={[s.cardTitle, { color: t.text, marginBottom: 8 }]}>Pending contributions</Text>
            {props.pending.length === 0 && <Text style={{ color: t.sub }}>All caught up 🎉</Text>}
            {props.pending.map((p, i) => (
              <View key={i} style={[s.listRow, { borderBottomColor: t.line }]}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: t.text, fontWeight: '600', fontSize: 14 }}>{p.name}</Text>
                  <Text style={{ color: p.hasPenalty ? '#F44336' : t.sub, fontSize: 12 }}>
                    Due {p.due}
                    {p.hasPenalty ? ' · penalty applied' : ''}
                  </Text>
                </View>
                <Text style={{ color: '#E65100', fontWeight: 'bold', fontSize: 14 }}>{kes(p.amount)}</Text>
              </View>
            ))}
          </View>
        </FadeIn>

        <FadeIn delay={800} style={{ flex: 1, minWidth: 300 }}>
          <View style={[s.card, { backgroundColor: t.card }]}>
            <Text style={[s.cardTitle, { color: t.text, marginBottom: 8 }]}>Your groups</Text>
            {props.groups.map((g, i) => (
              <View key={i} style={[s.listRow, { borderBottomColor: t.line }]}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: t.text, fontWeight: '600', fontSize: 14 }}>{g.name}</Text>
                  <Text style={{ color: t.sub, fontSize: 12 }}>{g.members} members</Text>
                </View>
                <View style={[s.status, { backgroundColor: g.active ? '#4CAF50' : '#F44336' }]}>
                  <Text style={{ color: '#fff', fontSize: 10, fontWeight: '600' }}>{g.active ? 'Active' : 'Inactive'}</Text>
                </View>
              </View>
            ))}
          </View>
        </FadeIn>
      </View>

      <FadeIn delay={900}>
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
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  status: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 12 },
});