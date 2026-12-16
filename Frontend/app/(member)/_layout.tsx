import React, { useContext } from 'react';
import { View, Text, Image, TouchableOpacity, StyleSheet, useWindowDimensions } from 'react-native';
import { Slot, usePathname, useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { AuthContext } from '../../app/_layout';              // same as dashboard.tsx
import { MemberDesktopNav } from '../components/MemberBottomNav'; // same as dashboard.tsx

export default function MemberLayout() {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 768;
  const pathname = usePathname();
  const router = useRouter();
  const { setUserRole } = useContext(AuthContext)!;

  const last = pathname.split('/').filter(Boolean).pop() || 'dashboard';

// Route filename → sidebar key (only where the names differ)
const routeToKey: Record<string, string> = {
  dashboard: 'home',
  chat: 'Groupchat',
  'private-chat-list': 'private-chat',
};

const current = routeToKey[last] ?? last;

  const handleLogout = async () => {
    await AsyncStorage.multiRemove([
      'userToken', 'userId', 'userEmail', 'userFirstName', 'userLastName',
      'userRole', 'userStatus', 'userTenantId', 'userGroupId',
    ]);
    setUserRole(null);
    router.replace('/(auth)');
  };

  // Phones: do nothing, each screen keeps its own header and bottom nav
  if (!isDesktop) return <Slot />;

  return (
    <View style={{ flex: 1 }}>
      {/* Full-width header */}
      <View style={s.header}>
        <View style={s.logoRow}>
          <Image source={require('../../assets/images/logo.png')} style={s.logo} /> {/* same as dashboard.tsx */}
          <Text style={s.black}>MAN</Text>
          <Text style={s.green}>POWER</Text>
        </View>

        <View style={s.icons}>
          <TouchableOpacity style={s.iconBtn} onPress={() => router.push('/(member)/notifications' as any)}>
            <Ionicons name="notifications" size={22} color="#4CAF50" />
            <Text style={s.iconText}>Notifications</Text>
          </TouchableOpacity>
          <TouchableOpacity style={s.iconBtn} onPress={() => router.push('/(member)/profile' as any)}>
            <Ionicons name="person" size={22} color="#4CAF50" />
            <Text style={s.iconText}>Profile</Text>
          </TouchableOpacity>
          <TouchableOpacity style={s.iconBtn} onPress={handleLogout}>
            <Ionicons name="log-out" size={22} color="#F44336" />
            <Text style={[s.iconText, { color: '#F44336' }]}>Logout</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Sidebar + screen */}
      <View style={{ flex: 1, flexDirection: 'row' }}>
        <MemberDesktopNav current={current as any} isDarkMode={false} />
        <View style={{ flex: 1 }}>
          <Slot />
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  header: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 20, paddingVertical: 10, backgroundColor: '#C8E6C9',
    borderBottomWidth: 1, borderBottomColor: '#A5D6A7', minHeight: 60,
  },
  logoRow: { flexDirection: 'row', alignItems: 'center' },
  logo: { width: 36, height: 36, resizeMode: 'contain', marginRight: 6 },
  black: { fontSize: 18, fontWeight: 'bold', color: '#000' },
  green: { fontSize: 18, fontWeight: 'bold', color: '#4CAF50', marginLeft: 4 },
  icons: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconBtn: { alignItems: 'center', justifyContent: 'center', padding: 4, minWidth: 45 },
  iconText: { fontSize: 9, color: '#2E7D32', marginTop: 2, fontWeight: '500' },
});